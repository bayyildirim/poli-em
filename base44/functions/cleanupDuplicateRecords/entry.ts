import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  return error?.status === 429 || String(error?.message || '').includes('Rate limit');
};

const withRetry = async (operation, label, maxAttempts = 3) => {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) throw error;
      const delay = 2000 * Math.pow(2, attempt);
      console.warn(`${label} rate limit, ${delay}ms beklenip yeniden denenecek`);
      await wait(delay);
    }
  }
};

const listWithPagination = async (base44) => {
  const allRecords = [];
  const pageSize = 100;
  let skip = 0;
  let hasMore = true;

  while (hasMore) {
    const batch = await withRetry(
      () => base44.asServiceRole.entities.PolicyRecord.list(null, pageSize, skip),
      'Fetch batch'
    ) || [];
    
    if (batch.length === 0) {
      hasMore = false;
    } else {
      allRecords.push(...batch);
      skip += pageSize;
      await wait(500);
    }
  }

  return allRecords;
};

const normalizePoliceNo = (val) => {
  if (val == null) return '';
  return String(val).trim().replace(/\s+/g, '').toLocaleLowerCase('tr-TR');
};

const normalizePrim = (val) => {
  if (val == null || val === '') return '';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '.'));
  if (isNaN(num)) return '';
  return num.toFixed(2);
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    const allRecords = await listWithPagination(base44);
    
    // Poliçe No + Brüt Prim + Şirket bazında grupla
    const groupMap = {};
    for (const record of allRecords) {
      const data = record.extracted_data || {};
      const policeNo = normalizePoliceNo(data.police_no || data.policeno || data.yenileme_no || data.ürün_no);
      let zeyilNo = normalizePoliceNo(data.zeyil_no);
      if (!zeyilNo || zeyilNo === '0' || zeyilNo === '00' || zeyilNo === 'no-zeyil') {
        zeyilNo = '0';
      }
      const prim = normalizePrim(data['brüt_prim'] || data['brut_prim']);
      const companyId = (record.company_id || '').trim();

      // Poliçe no yoksa gruplama yapma
      if (!policeNo) continue;

      const key = `${policeNo}|${zeyilNo}|${prim}|${companyId}`;
      if (!groupMap[key]) groupMap[key] = [];
      groupMap[key].push(record);
    }

    // Birden fazla kayıt olan grupları bul
    const duplicateGroups = Object.entries(groupMap).filter(([_, recs]) => recs.length > 1);

    let deletedCount = 0;
    const deletedDetails = [];

    for (const [groupKey, recs] of duplicateGroups) {
      // En iyisini tut: completed > diğerleri, aynıysa en yeni
      const sorted = [...recs].sort((a, b) => {
        if (a.extraction_status === 'completed' && b.extraction_status !== 'completed') return -1;
        if (b.extraction_status === 'completed' && a.extraction_status !== 'completed') return 1;
        return new Date(b.created_date) - new Date(a.created_date);
      });

      const keep = sorted[0];
      const toDelete = sorted.slice(1);

      for (const rec of toDelete) {
        try {
          await withRetry(
            () => base44.asServiceRole.entities.PolicyRecord.update(rec.id, {
              extraction_status: 'duplicate',
              extraction_error: `Mükerrer Kayıt: ${keep.id} ID'li güncel kayıt kullanılıyor.`
            }),
            `Mark duplicate ${rec.id}`
          );
          deletedCount++;
          
          try {
            await base44.asServiceRole.entities.FileChangeLog.create({
              event_type: 'modified',
              file_name: rec.file_name || 'Mükerrer Kayıt',
              folder_path: rec.folder_path || 'Sistem Temizliği',
              branch_id: rec.branch_id,
              branch_name: rec.branch_name,
              watcher_id: 'duplicate_cleanup'
            });
          } catch(e) {}
          
          if (deletedDetails.length < 1000) {
            deletedDetails.push({
              police_no: rec.extracted_data?.police_no || rec.extracted_data?.policeno || '',
              brut_prim: rec.extracted_data?.['brüt_prim'] || rec.extracted_data?.['brut_prim'] || '',
              company_name: rec.company_name || '',
              file_name: rec.file_name || '',
              folder_path: rec.folder_path || '',
              branch_name: rec.branch_name || '',
              kept_id: keep.id,
              deleted_id: rec.id
            });
          }
        } catch (e) {
          console.error(`Failed to update ${rec.id}:`, e.message);
        }
        await wait(300);
      }
    }

    return Response.json({
      success: true,
      total_records: allRecords.length,
      duplicate_groups: duplicateGroups.length,
      deleted_count: deletedCount,
      message: `${deletedCount} duplicate kayıt silindi (${duplicateGroups.length} grup) — Poliçe No + Zeyil No + Brüt Prim + Şirket eşleşmesi`,
      details: deletedDetails
    });
  } catch (error) {
    console.error('cleanupDuplicateRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});