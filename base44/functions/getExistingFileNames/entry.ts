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

    // Şube bazlı filtre varsa sadece o şubenin kayıtlarını çek (çok daha hızlı)
    const allRecords = [];
    let skip = 0;
    const batchSize = 500;
    let hasMore = true;

    while (hasMore) {
      const batch = await withRetry(() => {
        if (branchId) {
          return base44.asServiceRole.entities.PolicyRecord.filter(
            { branch_id: branchId }, null, batchSize, skip
          );
        }
        return base44.asServiceRole.entities.PolicyRecord.list(null, batchSize, skip);
      });

      if (!batch || batch.length === 0) {
        hasMore = false;
      } else {
        allRecords.push(...batch);
        skip += batchSize;
        if (batch.length < batchSize) hasMore = false;
      }
    }

    console.log(`[INFO] ${allRecords.length} kayıt çekildi (branch: ${branchId || 'tümü'})`);

    const existingMap = new Map(
      allRecords
        .filter(r => r.file_name)
        .map(r => [normalizeFilename(r.file_name), toUpperCaseName(r.file_name)])
    );

    const found = fileNames.filter(f => existingMap.has(normalizeFilename(f)));
    const existingOriginal = found.map(f => existingMap.get(normalizeFilename(f)));

    console.log(`[INFO] İstenen: ${fileNames.length}, Bulunan: ${existingOriginal.length}`);

    return Response.json({ existing_file_names: existingOriginal });
  } catch (error) {
    console.error('getExistingFileNames error:', error?.message || error);
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
});