import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
};

const withRetry = async (fn, maxAttempts = 5) => {
  let lastError;
  for (let i = 0; i < maxAttempts; i++) {
    try { return await fn(); } catch (e) {
      lastError = e;
      if (!isRateLimitError(e) || i === maxAttempts - 1) throw e;
      await wait(2000 * (i + 1));
    }
  }
  throw lastError;
};

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const allRecords = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date'));

    const POLICE_VARIANTS = ['police', 'policee', 'policepolice', 'policepoliçe', 'poliçe', 'policebelgesi'];

    let fixedCount = 0;
    const fixed = [];

    for (const record of allRecords) {
      const data = record.extracted_data || {};
      const policeZeyilAdi = data.police_zeyil_adi || '';
      const normalized = normalizeText(policeZeyilAdi);
      const zeyilNo = String(data.zeyil_no || '').trim();

      // DURUM 1: Zeyil olarak işaretlenmiş ama zeyil_no açıkça "0" → Ana poliçe
      const isMarkedAsZeyil = normalized && !POLICE_VARIANTS.includes(normalized);
      if (isMarkedAsZeyil && zeyilNo === '0') {
        const newData = { ...data, police_zeyil_adi: 'Poliçe' };
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extracted_data: newData,
          document_type: 'Poliçe',
          zeyil_type: null
        }));
        fixedCount++;
        fixed.push({ id: record.id, file_name: record.file_name, change: 'zeyil_no=0 → Poliçe olarak düzeltildi' });
        await wait(200);
        continue;
      }

      // DURUM 2: Eski yanlış mantıkla zeyil_no 0→1 yapılmış olabilecek kayıtları bul
      // Zeyil olarak işaretlenmiş, zeyil_no="1", ama zeyil_type boş → şüpheli, yeniden çıkarmaya gönder
      if (isMarkedAsZeyil && zeyilNo === '1' && !record.zeyil_type && record.file_url) {
        // Bu kaydı yeniden extraction'a gönder, doğru mantık artık extractPdfData'da var
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: 'pending',
          extraction_error: 'Zeyil_no=1 ve zeyil_type boş — yeniden doğrulama için tekrar çıkarılacak'
        }));
        fixedCount++;
        fixed.push({ id: record.id, file_name: record.file_name, change: 'zeyil_no=1 & zeyil_type boş → yeniden extraction\'a gönderildi' });
        await wait(200);
      }
    }

    return Response.json({
      success: true,
      fixed_count: fixedCount,
      total_checked: allRecords.length,
      fixed_records: fixed
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});