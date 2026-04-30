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

const norm = (s) => String(s || '').toLocaleLowerCase('tr-TR')
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    let body = {};
    try { body = await req.json(); } catch (_) {}
    const dryRun = body.dry_run === true;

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

    // Hedef: Neova + description "GENİŞLETİLMİŞ KASKO KATILIM SİGORTA POLİÇESİ YENİLEMESİ"
    // (yenileme = ana poliçedir)
    const targetDescNorm = norm('GENİŞLETİLMİŞ KASKO KATILIM SİGORTA POLİÇESİ YENİLEMESİ');

    const targets = records.filter(r => {
      const company = norm(r.company_name);
      if (!company.includes('neova')) return false;
      const desc = norm(r.extracted_data?.description);
      const matchesDesc = desc.includes(targetDescNorm) || (targetDescNorm.includes(desc) && desc.length > 20);
      if (!matchesDesc) return false;
      // Sadece YANLIŞ işaretli olanları (Poliçe olmayanları) hedefle
      return r.document_type !== 'Poliçe';
    });

    const samples = targets.slice(0, 10).map(r => ({
      id: r.id,
      file_name: r.file_name,
      company_name: r.company_name,
      description: r.extracted_data?.description,
      document_type: r.document_type,
      zeyil_type: r.zeyil_type,
      police_zeyil_adi: r.extracted_data?.police_zeyil_adi,
    }));

    if (dryRun) {
      return Response.json({
        dry_run: true,
        total_records: records.length,
        target_count: targets.length,
        samples,
      });
    }

    let updated = 0;
    let failed = 0;
    for (const r of targets) {
      try {
        const newData = { ...(r.extracted_data || {}), police_zeyil_adi: 'Poliçe' };
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          extracted_data: newData,
          document_type: 'Poliçe',
          zeyil_type: null,
        }));
        updated++;
      } catch (e) {
        failed++;
        console.error(`[MARK] ${r.id} failed:`, e.message);
      }
    }

    return Response.json({
      success: true,
      total_records: records.length,
      target_count: targets.length,
      updated,
      failed,
      samples,
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});