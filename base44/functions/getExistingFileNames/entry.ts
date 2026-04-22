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

    // Cursor-based pagination: en eski kayıttan başlayıp ileri doğru ilerle
    let cursor = null;
    let iteration = 0;
    const MAX_ITERATIONS = 20;

    while (iteration < MAX_ITERATIONS) {
      iteration++;
      if (iteration > 1) await wait(1000);
      const baseFilter = cursor ? { created_date: { $gt: cursor } } : {};
      if (branchId) baseFilter.branch_id = branchId;
      const batch = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter(baseFilter, 'created_date', BATCH)
      );
      if (!batch || batch.length === 0) break;
      const sizeBefore = serverFileNames.size;
      addRecords(batch);
      const added = serverFileNames.size - sizeBefore;
      console.log(`[INFO] Batch ${iteration}: ${batch.length} fetched, ${added} new (cursor: ${cursor || 'start'})`);
      if (batch.length < BATCH) break;
      const lastDate = batch[batch.length - 1]?.created_date;
      if (!lastDate || lastDate === cursor) break;
      cursor = lastDate;
    }

    console.log(`[INFO] Sunucuda toplam ${serverFileNames.size} benzersiz dosya yüklendi`);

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