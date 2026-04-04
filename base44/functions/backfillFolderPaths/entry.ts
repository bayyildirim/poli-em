import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      if (status !== 429 && status !== 502 || attempt === maxAttempts - 1) throw error;
      await wait(2000 * (attempt + 1));
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const batchSize = body.batch_size || 50;
    const startFrom = body.start_from || 0;

    // İlk çağrıda folder map oluştur
    if (startFrom === 0 || !body._skip_map) {
      // FileChangeLog'dan tüm kayıtları al
      let allLogs = [];
      let skip = 0;
      let hasMore = true;
      while (hasMore) {
        const batch = await withRetry(() => base44.asServiceRole.entities.FileChangeLog.list(null, 500, skip));
        if (!batch || batch.length === 0) { hasMore = false; } 
        else { allLogs.push(...batch); skip += 500; if (batch.length < 500) hasMore = false; }
      }

      // file_name -> folder_path map
      const folderMap = {};
      for (const log of allLogs) {
        if (log.file_name && log.folder_path) {
          const key = log.file_name.trim().toLowerCase();
          folderMap[key] = log.folder_path;
        }
      }

      // folder_path'i boş olan PolicyRecord'ları al
      let allRecords = [];
      skip = 0;
      hasMore = true;
      while (hasMore) {
        const batch = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 500, skip));
        if (!batch || batch.length === 0) { hasMore = false; }
        else { allRecords.push(...batch); skip += 500; if (batch.length < 500) hasMore = false; }
      }

      const needsUpdate = allRecords
        .filter(r => !r.folder_path && r.file_name)
        .map(r => ({ id: r.id, file_name: r.file_name }));

      // İlk batch'i işle
      let updated = 0;
      const end = Math.min(batchSize, needsUpdate.length);
      for (let i = 0; i < end; i++) {
        const record = needsUpdate[i];
        const key = record.file_name.trim().toLowerCase();
        const folderPath = folderMap[key];
        if (folderPath) {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, { folder_path: folderPath }));
          updated++;
          if (updated % 10 === 0) await wait(300);
        }
      }

      const remaining = needsUpdate.length - end;
      return Response.json({
        success: true,
        total_needs_update: needsUpdate.length,
        processed_in_this_batch: end,
        updated_in_this_batch: updated,
        remaining,
        done: remaining <= 0,
        next_start_from: end,
        _pending_ids: remaining > 0 ? needsUpdate.slice(end).map(r => ({ id: r.id, fn: r.file_name })) : [],
        _folder_map: remaining > 0 ? folderMap : undefined,
        message: remaining <= 0 
          ? `Tamamlandı! ${updated} kayıt güncellendi.`
          : `${end}/${needsUpdate.length} işlendi (${updated} güncellendi), ${remaining} kaldı...`
      });
    } else {
      // Devam çağrısı - pending_ids ve folder_map gönderilmeli
      const pendingIds = body._pending_ids || [];
      const folderMap = body._folder_map || {};
      
      const end = Math.min(batchSize, pendingIds.length);
      let updated = 0;
      
      for (let i = 0; i < end; i++) {
        const item = pendingIds[i];
        const key = item.fn.trim().toLowerCase();
        const folderPath = folderMap[key];
        if (folderPath) {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.id, { folder_path: folderPath }));
          updated++;
          if (updated % 10 === 0) await wait(300);
        }
      }

      const remainingIds = pendingIds.slice(end);
      const remaining = remainingIds.length;

      return Response.json({
        success: true,
        processed_in_this_batch: end,
        updated_in_this_batch: updated,
        remaining,
        done: remaining <= 0,
        _pending_ids: remaining > 0 ? remainingIds : [],
        _folder_map: remaining > 0 ? folderMap : undefined,
        message: remaining <= 0
          ? `Tamamlandı! Bu batch'te ${updated} kayıt güncellendi.`
          : `${end} kayıt işlendi (${updated} güncellendi), ${remaining} kaldı...`
      });
    }
  } catch (error) {
    console.error('backfillFolderPaths error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});