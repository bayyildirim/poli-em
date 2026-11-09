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
    }

    // "Poliçe kısmı boş" = document_type yok VEYA police_zeyil_adi yok (ve completed/processing/pending statüsünde olanlar)
    const emptyDocType = records.filter(r => !r.document_type);
    const emptyPoliceZeyilAdi = records.filter(r => {
      const v = r.extracted_data?.police_zeyil_adi;
      return !v || String(v).trim() === '';
    });
    const eitherEmpty = records.filter(r => {
      const pza = r.extracted_data?.police_zeyil_adi;
      const pzaEmpty = !pza || String(pza).trim() === '';
      return !r.document_type || pzaEmpty;
    });

    // Status breakdown
    const statusBreakdown = {};
    for (const r of eitherEmpty) {
      const s = r.extraction_status || 'unknown';
      statusBreakdown[s] = (statusBreakdown[s] || 0) + 1;
    }

    const samples = eitherEmpty.slice(0, 15).map(r => ({
      id: r.id,
      file_name: r.file_name,
      company_name: r.company_name,
      policy_type_name: r.policy_type_name,
      document_type: r.document_type,
      zeyil_type: r.zeyil_type,
      police_zeyil_adi: r.extracted_data?.police_zeyil_adi,
      description: r.extracted_data?.description,
      extraction_status: r.extraction_status,
      created_date: r.created_date,
    }));

    return Response.json({
      total_records: records.length,
      empty_document_type_count: emptyDocType.length,
      empty_police_zeyil_adi_count: emptyPoliceZeyilAdi.length,
      either_empty_count: eitherEmpty.length,
      status_breakdown: statusBreakdown,
      samples,
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});