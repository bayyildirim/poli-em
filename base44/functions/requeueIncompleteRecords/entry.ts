import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (err) => err?.status === 429 || String(err?.message || '').toLowerCase().includes('rate limit');
const withRetry = async (op, maxAttempts = 6) => {
  let lastErr;
  for (let i = 0; i < maxAttempts; i++) {
    try { return await op(); } catch (e) {
      lastErr = e;
      if (!isRateLimitError(e) || i === maxAttempts - 1) throw e;
      await wait(Math.min(20000, 2000 * (i + 1)));
    }
  }
  throw lastErr;
};

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '' || String(v).trim().toUpperCase() === 'NULL';
const normalize = (v = '') => String(v).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

// Bir kaydın zorunlu alanlarının eksik olup olmadığını kontrol eder
const isIncomplete = (r) => {
  const d = r.extracted_data || {};
  if (isEmpty(d.tanzim_tarihi) && isEmpty(d['düzenleme_tarihi']) && isEmpty(d['duzenleme_tarihi'])) return true;
  if (isEmpty(d.police_zeyil_adi)) return true;
  if (isEmpty(d.adi_soyadi) && isEmpty(d.sigortali_adi)) return true;
  if (isEmpty(d.police_no)) return true;
  if (isEmpty(d['brüt_prim']) && isEmpty(d.brut_prim)) return true;
  if (isEmpty(d.para_birimi)) return true;
  if (isEmpty(d.kur)) return true;
  if (isEmpty(d.baslangic_tarihi)) return true;
  const typeNorm = normalize(r.policy_type_name || '');
  const isVehicle = ['trafik', 'kasko', 'imm', 'koltuk', 'arac', 'motorlutasit', 'zmms'].some(k => typeNorm.includes(k));
  if (isVehicle && isEmpty(d.plaka) && isEmpty(d.arac_plaka)) return true;
  if (r.document_type === 'Zeyil' && isEmpty(d.zeyil_no)) return true;
  return false;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    let body = {};
    try { body = await req.json(); } catch (_) {}
    const limit = Math.min(body.limit || 150, 300);

    const rerunBatchId = `requeue_${Date.now()}`;
    let scanned = 0;
    let queued = 0;
    let skip = 0;
    const pageSize = 200;

    // Eksik + henüz pending/processing olmayan kayıtları tara ve kuyruğa al
    while (queued < limit) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', pageSize, skip);
      if (!batch || batch.length === 0) break;
      scanned += batch.length;

      for (const r of batch) {
        if (queued >= limit) break;
        if (r.extraction_status === 'duplicate') continue;
        if (r.extraction_status === 'pending' || r.extraction_status === 'processing') continue;
        if (!isIncomplete(r)) continue;
        try {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
            extraction_status: 'pending',
            extraction_error: null,
            rerun_batch_id: rerunBatchId
          }));
          queued += 1;
          await wait(120);
        } catch (e) {
          console.error(`Queue error for ${r.id}:`, e.message);
        }
      }

      skip += pageSize;
      if (batch.length < pageSize) break;
    }

    return Response.json({ success: true, scanned, queued, rerun_batch_id: rerunBatchId });
  } catch (error) {
    console.error('requeueIncompleteRecords error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});