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
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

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

    // Yardımcı fonksiyon: kayıt -> file dto
    const toFileDto = (r) => ({
      id: r.id,
      file_name: r.file_name,
      branch_name: r.branch_name || '',
      folder_path: r.folder_path || '',
      created_date: r.created_date,
      extraction_status: r.extraction_status,
    });

    // 1) ÇİFT KAYIT: Aynı şirket + poliçe_no + şablon no
    const policyGroups = new Map();
    for (const r of records) {
      const policeNo = String(r.extracted_data?.police_no || '').trim();
      const templateNo = String(r.used_template_number || 'no-template').trim();
      const companyId = String(r.company_id || '').trim();
      if (!policeNo || !companyId) continue;

      const key = `${policeNo}|${templateNo}|${companyId}`;
      if (!policyGroups.has(key)) policyGroups.set(key, []);
      policyGroups.get(key).push(r);
    }

    const duplicateRecordGroups = [];
    for (const [key, recs] of policyGroups.entries()) {
      if (recs.length < 2) continue;
      const [policeNo, templateNo, companyId] = key.split('|');
      duplicateRecordGroups.push({
        police_no: policeNo,
        template_no: templateNo === 'no-template' ? '' : templateNo,
        company_id: companyId,
        company_name: recs[0].company_name || '',
        sigortali: recs[0].extracted_data?.adi_soyadi || recs[0].extracted_data?.sigortali_adi || '',
        files: recs.map(toFileDto).sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
      });
    }
    duplicateRecordGroups.sort((a, b) => {
      const aMax = Math.max(...a.files.map(f => new Date(f.created_date).getTime()));
      const bMax = Math.max(...b.files.map(f => new Date(f.created_date).getTime()));
      return bMax - aMax;
    });

    // 2) AYNI DOSYA İSMİ: Aynı file_name birden çok kayıtta (sistem sorunu)
    const fileNameGroups = new Map();
    for (const r of records) {
      const fileName = String(r.file_name || '').trim().toUpperCase();
      if (!fileName) continue;
      if (!fileNameGroups.has(fileName)) fileNameGroups.set(fileName, []);
      fileNameGroups.get(fileName).push(r);
    }

    const sameFileNameGroups = [];
    for (const [fileName, recs] of fileNameGroups.entries()) {
      if (recs.length < 2) continue;
      sameFileNameGroups.push({
        file_name: fileName,
        company_name: recs[0].company_name || '',
        sigortali: recs[0].extracted_data?.adi_soyadi || recs[0].extracted_data?.sigortali_adi || '',
        files: recs.map(toFileDto).sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
      });
    }
    sameFileNameGroups.sort((a, b) => {
      const aMax = Math.max(...a.files.map(f => new Date(f.created_date).getTime()));
      const bMax = Math.max(...b.files.map(f => new Date(f.created_date).getTime()));
      return bMax - aMax;
    });

    return Response.json({
      success: true,
      total_records: records.length,
      // Çift kayıt (gerçek duplikat)
      duplicate_record_count: duplicateRecordGroups.length,
      duplicate_record_files: duplicateRecordGroups.reduce((sum, g) => sum + g.files.length, 0),
      duplicate_records: duplicateRecordGroups,
      // Aynı dosya ismi (sistem sorunu)
      same_filename_count: sameFileNameGroups.length,
      same_filename_files: sameFileNameGroups.reduce((sum, g) => sum + g.files.length, 0),
      same_filename_groups: sameFileNameGroups,
    });
  } catch (error) {
    console.error('findDiskDuplicatesByPolicyNo error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});