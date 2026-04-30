import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 4) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      await wait(1500 * (attempt + 1));
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const BATCH = 5000;

    // Tüm kayıtları çek (newest + oldest + middle)
    const newestFirst = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH)
    );
    const seen = new Set();
    const records = [];
    for (const r of newestFirst) {
      if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
    }

    if (newestFirst.length === BATCH) {
      await wait(800);
      const oldestFirst = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH)
      );
      for (const r of oldestFirst) {
        if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
      }

      const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
      const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
      if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
        await wait(800);
        try {
          const middleBatch = await withRetry(() =>
            base44.asServiceRole.entities.PolicyRecord.filter(
              { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } },
              '-created_date',
              BATCH
            )
          );
          for (const r of middleBatch) {
            if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
          }
        } catch (_) {}
      }
    }

    // Aynı poliçe_no + zeyil_no + company_id sahip ama farklı file_name'li grupları bul
    const groups = new Map(); // key: "policeNo|zeyilNo|companyId" -> [records]
    for (const r of records) {
      const policeNo = String(r.extracted_data?.police_no || '').trim();
      const zeyilNo = String(r.extracted_data?.zeyil_no ?? '').trim();
      const companyId = String(r.company_id || '').trim();
      if (!policeNo || !companyId) continue;

      const key = `${policeNo}|${zeyilNo}|${companyId}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }

    // Sadece 2+ kaydı olan ve farklı file_name'li grupları al
    const duplicateGroups = [];
    for (const [key, recs] of groups.entries()) {
      if (recs.length < 2) continue;
      const fileNames = new Set(recs.map(r => (r.file_name || '').trim().toUpperCase()));
      if (fileNames.size < 2) continue; // Aynı isimli dosyalar — gerçek duplikat değil

      const [policeNo, zeyilNo, companyId] = key.split('|');
      duplicateGroups.push({
        police_no: policeNo,
        zeyil_no: zeyilNo,
        company_id: companyId,
        company_name: recs[0].company_name || '',
        sigortali: recs[0].extracted_data?.adi_soyadi || recs[0].extracted_data?.sigortali_adi || '',
        files: recs.map(r => ({
          id: r.id,
          file_name: r.file_name,
          branch_name: r.branch_name || '',
          folder_path: r.folder_path || '',
          created_date: r.created_date,
          extraction_status: r.extraction_status,
        })).sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
      });
    }

    // En yeni grupları üste
    duplicateGroups.sort((a, b) => {
      const aMax = Math.max(...a.files.map(f => new Date(f.created_date).getTime()));
      const bMax = Math.max(...b.files.map(f => new Date(f.created_date).getTime()));
      return bMax - aMax;
    });

    return Response.json({
      success: true,
      total_records: records.length,
      duplicate_group_count: duplicateGroups.length,
      total_duplicate_files: duplicateGroups.reduce((sum, g) => sum + g.files.length, 0),
      groups: duplicateGroups,
    });
  } catch (error) {
    console.error('findDiskDuplicatesByPolicyNo error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});