import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(r => setTimeout(r, ms));
const withRetry = async (op, max = 4) => {
  let last;
  for (let i = 0; i < max; i++) {
    try { return await op(); } catch (e) {
      last = e;
      const s = e?.status || e?.response?.status;
      if (![429, 500, 502, 503].includes(s) || i === max - 1) throw e;
      await wait(1500 * (i + 1));
    }
  }
  throw last;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const BATCH = 5000;
    const seen = new Set();
    const records = [];

    const newest = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH));
    for (const r of newest) { if (!seen.has(r.id)) { seen.add(r.id); records.push(r); } }

    if (newest.length === BATCH) {
      await wait(800);
      const oldest = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH));
      for (const r of oldest) { if (!seen.has(r.id)) { seen.add(r.id); records.push(r); } }

      const newestOldest = newest[newest.length - 1]?.created_date;
      const oldestNewest = oldest[oldest.length - 1]?.created_date;
      if (newestOldest && oldestNewest && oldestNewest < newestOldest) {
        await wait(800);
        try {
          const middle = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter(
            { created_date: { $gte: oldestNewest, $lte: newestOldest } }, '-created_date', BATCH
          ));
          for (const r of middle) { if (!seen.has(r.id)) { seen.add(r.id); records.push(r); } }
        } catch (_) {}
      }
    }

    // Hedef: document_type "Zeyil" + zeyil_no boş veya "0"
    const targets = records.filter(r => {
      if (r.document_type !== 'Zeyil') return false;
      const z = r.extracted_data?.zeyil_no;
      const zStr = String(z ?? '').trim();
      return z === null || z === undefined || zStr === '' || zStr === '0';
    });

    const batchId = `requeue-zeyil-no-${Date.now()}`;
    let updated = 0;
    let failed = 0;

    // Sıralı güncelle (paralel rate-limit'e takılır)
    for (const r of targets) {
      try {
        // zeyil_no'yu temizle ki yeni extract sırasında required kontrolü tetiklensin
        const newData = { ...(r.extracted_data || {}) };
        delete newData.zeyil_no;

        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          extracted_data: newData,
          extraction_status: 'pending',
          extraction_error: null,
          rerun_batch_id: batchId,
        }));
        updated++;
      } catch (e) {
        failed++;
        console.error(`[REQUEUE] ${r.id} failed:`, e.message);
      }
    }

    // İlk birkaç kaydı tetikle, gerisi sırayla işlensin (processNextPendingRecord zinciri devam ettirir)
    const firstFew = targets.slice(0, 5);
    for (const r of firstFew) {
      if (!r.file_url) continue;
      base44.asServiceRole.functions.invoke('extractPdfData', {
        record_id: r.id,
        file_url: r.file_url,
        rerun_batch_id: batchId,
        force_reextract_all: true,
      }).catch(() => {});
    }

    return Response.json({
      success: true,
      total_targets: targets.length,
      updated,
      failed,
      batch_id: batchId,
      message: `${updated} kayıt yeniden işleme alındı. İşlem arka planda devam ediyor.`,
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});