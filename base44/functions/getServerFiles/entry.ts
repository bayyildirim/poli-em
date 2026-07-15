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
  const agentToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incoming = req.headers.get('x-watcher-token');

  if (!agentToken || incoming !== agentToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const base44 = createClientFromRequest(req);
    const BATCH = 5000;

    // Strategy proven in loadAllPolicyRecords: newest-first + oldest-first + middle-range
    const newestFirst = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH)
    );
    const seen = new Set();
    const records = [];
    for (const r of newestFirst) {
      if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
    }
    console.log(`[getServerFiles] Newest-first: ${newestFirst.length}`);

    if (newestFirst.length === BATCH) {
      await wait(1000);
      const oldestFirst = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH)
      );
      let addedOld = 0;
      for (const r of oldestFirst) {
        if (!seen.has(r.id)) { seen.add(r.id); records.push(r); addedOld++; }
      }
      console.log(`[getServerFiles] Oldest-first: ${oldestFirst.length} (${addedOld} new)`);

      // Middle range: newest+oldest 5000+5000 olsa bile aradaki kayıtlar boş olabilir
      const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
      const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
      if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
        await wait(1000);
        try {
          const middleBatch = await withRetry(() =>
            base44.asServiceRole.entities.PolicyRecord.filter(
              { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } },
              '-created_date',
              BATCH
            )
          );
          let addedMid = 0;
          for (const r of middleBatch) {
            if (!seen.has(r.id)) { seen.add(r.id); records.push(r); addedMid++; }
          }
          console.log(`[getServerFiles] Middle-range: ${middleBatch.length} (${addedMid} new)`);
        } catch (e) {
          console.warn(`[getServerFiles] Middle range failed: ${e.message}`);
        }
      }
    }

    console.log(`[getServerFiles] Total unique: ${records.length}`);
    const files = records.filter(r => r.file_name).map(r => {
      let folder = r.folder_path || '';
      // Tam yoldan son klasör adını çıkar
      if (folder.includes('/') || folder.includes('\\')) {
        const parts = folder.replace(/\\/g, '/').split('/').filter(Boolean);
        folder = parts[parts.length - 1] || folder;
      }
      // Watcher'ın normalize etttiği formata çevir: BÜYÜK HARF + trim
      const normalizedName = r.file_name.trim().toUpperCase();
      // Elle yüklenen kayıtlar watcher'ın izlediği klasörlerde bulunmaz — folder_path boş olur.
      // Bu kayıtları reverse-sync silme kontrolünden hariç tutmak için işaretle.
      const isManual = !r.folder_path || String(r.folder_path).trim() === '';
      return {
        name: normalizedName,
        folder: folder,
        branch_name: r.branch_name || '',
        branch_id: r.branch_id || '',
        is_manual: isManual
      };
    });
    const nullCount = records.filter(r => !r.file_name).length;

    // Duplikat tespiti
    const nameCountMap = new Map();
    files.forEach(f => {
      const key = f.name.trim().toLowerCase();
      nameCountMap.set(key, (nameCountMap.get(key) || 0) + 1);
    });
    const duplicates = [];
    nameCountMap.forEach((count, name) => {
      if (count > 1) duplicates.push({ name, count });
    });
    duplicates.sort((a, b) => b.count - a.count);

    const uniqueCount = nameCountMap.size;
    console.log(`[getServerFiles] Total records: ${records.length}, Files: ${files.length}, Unique: ${uniqueCount}, Null: ${nullCount}, Duplicates: ${duplicates.length}`);
    if (duplicates.length > 0) {
      console.log(`[getServerFiles] Top duplicates:`, duplicates.slice(0, 20));
    }

    return Response.json({ 
      files: files.map(f => f.name),
      files_with_folders: files.map(f => ({ name: f.name, folder: f.folder, branch: f.branch_name, branch_id: f.branch_id, is_manual: f.is_manual })),
      count: files.length,
      unique_count: uniqueCount,
      duplicates: duplicates.slice(0, 50),
      duplicate_total: duplicates.length,
      debug: { total_records: records.length, null_file_names: nullCount }
    });
  } catch (error) {
    console.error('getServerFiles error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});