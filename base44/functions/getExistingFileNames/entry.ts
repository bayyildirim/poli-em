import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const normalizeFilename = (name) => {
  if (!name) return '';
  return name.trim().toLowerCase();
};

const toUpperCaseName = (name) => {
  if (!name) return '';
  return name.trim().toUpperCase();
};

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
      const delay = 1500 * (attempt + 1);
      console.warn(`Attempt ${attempt + 1} failed (${status}), retrying in ${delay}ms...`);
      await wait(delay);
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  try {
    const body = await req.json();
    const fileNames = body.file_names || [];
    const branchId = body.branch_id || null;

    if (!Array.isArray(fileNames) || fileNames.length === 0) {
      return Response.json({ existing_file_names: [] });
    }

    // Sunucudaki tüm dosya adlarını BATCH halinde çek (SDK 5000 limiti aşımı için)
    const serverFileNames = new Map(); // normalized -> uppercase
    const BATCH = 5000;

    const addRecords = (records) => {
      for (const record of (records || [])) {
        if (record.file_name) {
          const norm = normalizeFilename(record.file_name);
          if (!serverFileNames.has(norm)) {
            serverFileNames.set(norm, toUpperCaseName(record.file_name));
          }
        }
      }
    };

    // Batch 1: newest first
    const newestFirst = await withRetry(() => {
      if (branchId) {
        return base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: branchId }, '-created_date', BATCH);
      }
      return base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH);
    });
    addRecords(newestFirst);

    await wait(1000); // Sunucu yükünü azaltmak için bekleme

    // Batch 2: oldest first (to catch records outside batch 1)
    const oldestFirst = await withRetry(() => {
      if (branchId) {
        return base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: branchId }, 'created_date', BATCH);
      }
      return base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH);
    });
    addRecords(oldestFirst);

    // Batch 3+: Her iki batch de full ise, ortada kayıp kayıtlar olabilir.
    if (newestFirst.length === BATCH && oldestFirst.length === BATCH) {
      const batch2Dates = oldestFirst.map(r => r.created_date).filter(Boolean).sort();
      const batch1Dates = newestFirst.map(r => r.created_date).filter(Boolean).sort();
      const batch2Newest = batch2Dates[batch2Dates.length - 1];
      const batch1Oldest = batch1Dates[0];
      console.log(`[INFO] Batch2 newest: ${batch2Newest}, Batch1 oldest: ${batch1Oldest}`);

      let cursor = batch2Newest;
      const upperBound = batch1Oldest;
      let iteration = 0;
      const MAX_ITERATIONS = 10;
      while (iteration < MAX_ITERATIONS) {
        await wait(1000);
        iteration++;
        const gapBatch = await withRetry(() => {
          const filter = branchId
            ? { branch_id: branchId, created_date: { $gte: cursor, $lte: upperBound } }
            : { created_date: { $gte: cursor, $lte: upperBound } };
          return base44.asServiceRole.entities.PolicyRecord.filter(filter, 'created_date', BATCH);
        });
        if (!gapBatch || gapBatch.length === 0) break;
        const sizeBefore = serverFileNames.size;
        addRecords(gapBatch);
        const added = serverFileNames.size - sizeBefore;
        console.log(`[INFO] Gap batch ${iteration}: ${gapBatch.length} fetched, ${added} new (cursor: ${cursor})`);
        if (gapBatch.length < BATCH) break;
        const lastDate = gapBatch[gapBatch.length - 1]?.created_date;
        if (!lastDate || lastDate === cursor) break;
        cursor = lastDate;
        if (cursor >= upperBound) break;
      }
    }

    console.log(`[INFO] Sunucuda toplam ${serverFileNames.size} benzersiz dosya yüklendi (${newestFirst.length} + ${oldestFirst.length} batch)`);

    // İstenen dosya adlarını set üzerinden kontrol et
    const existingOriginal = [];
    for (const name of fileNames) {
      const norm = normalizeFilename(name);
      if (serverFileNames.has(norm)) {
        existingOriginal.push(serverFileNames.get(norm));
      }
    }

    console.log(`[INFO] İstenen: ${fileNames.length}, Bulunan: ${existingOriginal.length}`);

    return Response.json({ existing_file_names: existingOriginal });
  } catch (error) {
    console.error('getExistingFileNames error:', error?.message || error);
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
});