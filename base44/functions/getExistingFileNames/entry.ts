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

    // Sunucudaki tüm dosya adlarını BİR KEZ çek ve set olarak tut
    const serverFileNames = new Map(); // normalized -> uppercase
    let skip = 0;
    const fetchBatchSize = 500;
    let hasMore = true;

    while (hasMore) {
      const recordBatch = await withRetry(() => {
        if (branchId) {
          return base44.asServiceRole.entities.PolicyRecord.filter(
            { branch_id: branchId }, null, fetchBatchSize, skip
          );
        }
        return base44.asServiceRole.entities.PolicyRecord.list(null, fetchBatchSize, skip);
      });

      if (!recordBatch || recordBatch.length === 0) {
        hasMore = false;
      } else {
        recordBatch.forEach(record => {
          if (record.file_name) {
            const norm = normalizeFilename(record.file_name);
            if (!serverFileNames.has(norm)) {
              serverFileNames.set(norm, toUpperCaseName(record.file_name));
            }
          }
        });
        skip += fetchBatchSize;
        if (recordBatch.length < fetchBatchSize) hasMore = false;
      }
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