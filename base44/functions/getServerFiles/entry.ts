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

    // Batch 1: newest first
    const newestFirst = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH)
    );

    await wait(1000);

    // Batch 2: oldest first
    const oldestFirst = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH)
    );

    // Merge & dedupe by id
    const seen = new Set();
    const records = [];
    for (const r of [...newestFirst, ...oldestFirst]) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        records.push(r);
      }
    }

    // Batch 3+: Her iki batch de full ise, ortada kayıp kayıtlar olabilir.
    // Batch 2'nin en yeni tarihinden başlayıp ileri doğru sayfa sayfa çek.
    if (newestFirst.length === BATCH && oldestFirst.length === BATCH) {
      const batch2Dates = oldestFirst.map(r => r.created_date).filter(Boolean).sort();
      const batch1Dates = newestFirst.map(r => r.created_date).filter(Boolean).sort();
      const batch2Newest = batch2Dates[batch2Dates.length - 1];
      const batch1Oldest = batch1Dates[0];
      console.log(`[getServerFiles] Batch2 newest: ${batch2Newest}, Batch1 oldest: ${batch1Oldest}`);

      let cursor = batch2Newest;
      const upperBound = batch1Oldest;
      let iteration = 0;
      const MAX_ITERATIONS = 10;
      while (iteration < MAX_ITERATIONS) {
        await wait(1000);
        iteration++;
        // $gte ile başla, upperBound'a kadar getir; eşit tarihli kayıtları yakalar
        const gapBatch = await withRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.filter(
            { created_date: { $gte: cursor, $lte: upperBound } }, 'created_date', BATCH
          )
        );
        if (!gapBatch || gapBatch.length === 0) break;
        let addedInThisBatch = 0;
        for (const r of gapBatch) {
          if (!seen.has(r.id)) {
            seen.add(r.id);
            records.push(r);
            addedInThisBatch++;
          }
        }
        console.log(`[getServerFiles] Gap batch ${iteration}: ${gapBatch.length} fetched, ${addedInThisBatch} new (cursor: ${cursor})`);
        if (gapBatch.length < BATCH) break;
        const lastDate = gapBatch[gapBatch.length - 1]?.created_date;
        if (!lastDate || lastDate === cursor) break;
        cursor = lastDate;
        if (cursor >= upperBound) break;
      }
    }

    console.log(`[getServerFiles] Batched fetch: ${newestFirst.length} + ${oldestFirst.length} → ${records.length} unique`);
    const files = records.filter(r => r.file_name).map(r => {
      let folder = r.folder_path || '';
      // Tam yoldan son klasör adını çıkar
      if (folder.includes('/') || folder.includes('\\')) {
        const parts = folder.replace(/\\/g, '/').split('/').filter(Boolean);
        folder = parts[parts.length - 1] || folder;
      }
      // Watcher'ın normalize etttiği formata çevir: BÜYÜK HARF + trim
      const normalizedName = r.file_name.trim().toUpperCase();
      return {
        name: normalizedName,
        folder: folder,
        branch_name: r.branch_name || ''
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
      files_with_folders: files.map(f => ({ name: f.name, folder: f.folder, branch: f.branch_name })),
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