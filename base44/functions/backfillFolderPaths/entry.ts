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

    // FileChangeLog'dan tüm kayıtları al (folder_path bilgisi burada var)
    let allLogs = [];
    let skip = 0;
    let hasMore = true;
    while (hasMore) {
      const batch = await withRetry(() => base44.asServiceRole.entities.FileChangeLog.list(null, 500, skip));
      if (!batch || batch.length === 0) { hasMore = false; } 
      else { allLogs.push(...batch); skip += 500; if (batch.length < 500) hasMore = false; }
    }

    // file_name -> folder_path map oluştur (en son log kaydını kullan)
    const folderMap = new Map();
    for (const log of allLogs) {
      if (log.file_name && log.folder_path) {
        const key = log.file_name.trim().toLowerCase();
        folderMap.set(key, log.folder_path);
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

    const needsUpdate = allRecords.filter(r => !r.folder_path && r.file_name);
    let updated = 0;

    for (const record of needsUpdate) {
      const key = record.file_name.trim().toLowerCase();
      const folderPath = folderMap.get(key);
      if (folderPath) {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, { folder_path: folderPath }));
        updated++;
        if (updated % 10 === 0) await wait(500); // rate limit koruması
      }
    }

    return Response.json({
      success: true,
      total_records: allRecords.length,
      needs_update: needsUpdate.length,
      updated,
      log_entries: allLogs.length,
      folder_map_size: folderMap.size
    });
  } catch (error) {
    console.error('backfillFolderPaths error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});