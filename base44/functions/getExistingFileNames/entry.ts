import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeFilename = (name) => {
  if (!name) return '';
  // Watcher.py ile uyumlu: trim + lowercase
  return name.trim().toLowerCase();
};

const toTitleCase = (name) => {
  if (!name) return '';
  return name
    .trim()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const isRetryable = error?.status === 429 || error?.status === 500 || error?.status === 502 || error?.status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      const delay = 2000 * (attempt + 1);
      console.warn(`Attempt ${attempt + 1} failed, retrying in ${delay}ms...`);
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

    if (!Array.isArray(fileNames) || fileNames.length === 0) {
      return Response.json({ existing_file_names: [] });
    }

    // Tüm dosya adlarını getir (retry ile, pagination ile tüm records)
    const allRecords = await withRetry(async () => {
      const records = [];
      let skip = 0;
      let hasMore = true;
      while (hasMore) {
        const batch = await base44.asServiceRole.entities.PolicyRecord.list(null, 500, skip) || [];
        if (batch.length === 0) hasMore = false;
        else {
          records.push(...batch);
          skip += 500;
        }
      }
      return records;
    }, 'Fetch all records');

    const existingMap = new Map(
      allRecords
        .filter(r => r.file_name)
        .map(r => [normalizeFilename(r.file_name), toTitleCase(r.file_name)])
    );
    
    const found = fileNames.filter(f => 
     existingMap.has(normalizeFilename(f))
    );

    // Veritabanında olan orijinal adları döndür
    const existingOriginal = found.map(f => existingMap.get(normalizeFilename(f)));

    return Response.json({
     existing_file_names: existingOriginal
    });
  } catch (error) {
    console.error('getExistingFileNames error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});