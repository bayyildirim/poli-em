import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const BATCH_SIZE = 100;

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const withRetry = async (fn, retries = 4) => {
  let lastError;

  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!String(error.message || '').toLowerCase().includes('rate limit')) {
        throw error;
      }
      await sleep(1000 * (i + 1));
    }
  }

  throw lastError;
};

const deriveFromValue = (value) => {
  const rawValue = String(value || '').trim();
  const normalized = normalizeText(rawValue);

  if (!rawValue) {
    return { document_type: null, zeyil_type: null };
  }

  if (normalized === 'police' || normalized === 'policee' || normalized === 'policepolice' || normalized === 'policepoliçe') {
    return { document_type: 'Poliçe', zeyil_type: null };
  }

  return { document_type: 'Zeyil', zeyil_type: rawValue };
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    let body = {};

    try {
      body = await req.json();
    } catch (_) {}

    const isInternalCall = body.internal_secret && body.internal_secret === Deno.env.get('AGENT_SECRET_TOKEN');
    const user = isInternalCall ? null : await base44.auth.me();

    if (!isInternalCall && user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Fetch all records, then filter to those without document_type
    const allRecords = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000));
    const records = allRecords.filter(r => !r.document_type);
    
    const remainingRecords = records.map((record) => {
      const data = record.extracted_data || {};
      const policeZeyilAdi = data.police_zeyil_adi;
      
      // 1. If police_zeyil_adi exists, use it
      if (policeZeyilAdi && String(policeZeyilAdi).trim()) {
        return { record, ...deriveFromValue(policeZeyilAdi) };
      }
      
      // 2. Check zeyil_no field — if > 0, it's a Zeyil
      const zeyilNo = data.zeyil_no ?? data['zeyil_numarası'] ?? data['zeyil_numarasi'];
      if (zeyilNo !== undefined && zeyilNo !== null && zeyilNo !== '' && Number(zeyilNo) > 0) {
        return { record, document_type: 'Zeyil', zeyil_type: null };
      }
      
      // 3. Check file name for clues
      const fileName = normalizeText(record.file_name || '');
      if (fileName.includes('zeyil') || fileName.includes('iptal') || fileName.includes('iade')) {
        const rawName = String(record.file_name || '').trim();
        let zeyilType = null;
        if (fileName.includes('iptal')) zeyilType = 'İptal';
        else if (fileName.includes('iade')) zeyilType = 'İade';
        return { record, document_type: 'Zeyil', zeyil_type: zeyilType };
      }
      
      // 4. Default: assume Poliçe (no zeyil indicator = standard policy)
      return { record, document_type: 'Poliçe', zeyil_type: null };
    });

    if (remainingRecords.length === 0) {
      return Response.json({
        success: true,
        updated: 0,
        remaining: 0,
        completed: true
      });
    }

    const batch = remainingRecords.slice(0, BATCH_SIZE);
    let updated = 0;

    for (const item of batch) {
      const updateData = { document_type: item.document_type };
      if (item.zeyil_type !== undefined) updateData.zeyil_type = item.zeyil_type;
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.record.id, updateData));
      updated += 1;
      await sleep(100);
    }

    const remaining = Math.max(records.length - updated, 0);

    // Chain next batch if remaining
    if (remaining > 0) {
      // Fire and forget — don't await, just trigger
      base44.asServiceRole.functions.invoke('backfillPolicyDocumentTypes', {
        internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
      }).catch(() => {});
    }

    return Response.json({
      success: true,
      updated,
      remaining,
      total_without_type: records.length,
      completed: remaining === 0,
      message: remaining > 0 ? `${updated} kayıt güncellendi, ${remaining} kaldı. Devam ediyor...` : `Tamamlandı! ${updated} kayıt güncellendi.`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});