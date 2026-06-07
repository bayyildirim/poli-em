import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  return error?.status === 429 || String(error?.message || '').includes('Rate limit');
};

const withRetry = async (operation, label, maxAttempts = 4) => {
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

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Tüm 'duplicate' durumundaki kayıtları sayfalı olarak topla
    const duplicates = [];
    const pageSize = 100;
    let skip = 0;
    let hasMore = true;
    while (hasMore) {
      const batch = await withRetry(
        () => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'duplicate' }, null, pageSize, skip),
        'Fetch duplicates'
      ) || [];
      if (batch.length === 0) { hasMore = false; }
      else { duplicates.push(...batch); skip += pageSize; await wait(400); }
    }

    let deletedCount = 0;
    for (const rec of duplicates) {
      try {
        // Önce log bırak
        await base44.asServiceRole.entities.StatusChangeLog.create({
          record_id: rec.id,
          old_status: 'duplicate',
          new_status: 'duplicate_deleted',
          file_name: rec.file_name || '',
          company_name: rec.company_name || '',
          branch_name: rec.branch_name || '',
          trigger_source: 'purgeDuplicateRecords (manuel temizlik)'
        }).catch((e) => console.error('StatusChangeLog yazılamadı:', e.message));

        // Sonra sil
        await withRetry(
          () => base44.asServiceRole.entities.PolicyRecord.delete(rec.id),
          `Delete ${rec.id}`
        );
        deletedCount++;
      } catch (e) {
        console.error(`Silinemedi ${rec.id}:`, e.message);
      }
      await wait(250);
    }

    return Response.json({
      success: true,
      found: duplicates.length,
      deleted_count: deletedCount,
      message: `${deletedCount} mükerrer kayıt silindi ve loglandı.`
    });
  } catch (error) {
    console.error('purgeDuplicateRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});