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

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Tüm kayıtları al
    const allRecords = await listWithPagination(base44);
    
    // file_name bazında grupla
    const fileNameMap = {};
    for (const record of allRecords) {
      const key = (record.file_name || '').trim().toLocaleLowerCase('tr-TR');
      if (!key) continue;
      if (!fileNameMap[key]) fileNameMap[key] = [];
      fileNameMap[key].push(record);
    }

    // Birden fazla kayıt olan grupları bul
    const duplicateGroups = Object.entries(fileNameMap).filter(([_, recs]) => recs.length > 1);

    let deletedCount = 0;
    const deletedDetails = [];

    for (const [fileName, recs] of duplicateGroups) {
      // En son oluşturulanı (veya completed olanı) tut, gerisini sil
      const sorted = [...recs].sort((a, b) => {
        // Öncelik: completed > diğerleri
        if (a.extraction_status === 'completed' && b.extraction_status !== 'completed') return -1;
        if (b.extraction_status === 'completed' && a.extraction_status !== 'completed') return 1;
        // Aynı durumdaysa en yeni olan tutulur
        return new Date(b.created_date) - new Date(a.created_date);
      });

      const keep = sorted[0];
      const toDelete = sorted.slice(1);

      for (const rec of toDelete) {
        try {
          await withRetry(
            () => base44.asServiceRole.entities.PolicyRecord.delete(rec.id),
            `Delete ${rec.id}`
          );
          deletedCount++;
          if (deletedDetails.length < 10) {
            deletedDetails.push({
              file_name: rec.file_name,
              kept_id: keep.id,
              deleted_id: rec.id
            });
          }
        } catch (e) {
          console.error(`Failed to delete ${rec.id}:`, e.message);
        }
        await wait(300);
      }
    }

    return Response.json({
      success: true,
      total_records: allRecords.length,
      duplicate_groups: duplicateGroups.length,
      deleted_count: deletedCount,
      message: `${deletedCount} duplicate kayıt silindi (${duplicateGroups.length} grup)`,
      details: deletedDetails
    });
  } catch (error) {
    console.error('cleanupDuplicateRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});