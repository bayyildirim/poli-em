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

    let count = 0;
    let zeyilTotal = 0;
    const samples = [];
    const breakdown = { zero: 0, empty: 0, null: 0 };

    for (const r of records) {
      if (r.document_type !== 'Zeyil') continue;
      zeyilTotal++;
      const z = r.extracted_data?.zeyil_no;
      const zStr = String(z ?? '').trim();
      const isEmpty = z === null || z === undefined || zStr === '';
      const isZero = zStr === '0';
      if (isEmpty || isZero) {
        count++;
        if (isZero) breakdown.zero++;
        else if (z === null || z === undefined) breakdown.null++;
        else breakdown.empty++;
        if (samples.length < 20) {
          samples.push({
            id: r.id,
            file_name: r.file_name,
            company_name: r.company_name,
            zeyil_type: r.zeyil_type,
            zeyil_no: z,
            police_zeyil_adi: r.extracted_data?.police_zeyil_adi,
          });
        }
      }
    }

    return Response.json({
      total_records: records.length,
      total_zeyil_records: zeyilTotal,
      problem_count: count,
      breakdown,
      samples,
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});