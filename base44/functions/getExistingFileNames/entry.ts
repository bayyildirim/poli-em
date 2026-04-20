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

    // Dosya adlarını normalize et
    const normalizedMap = new Map();
    fileNames.forEach(name => {
      const norm = normalizeFilename(name);
      normalizedMap.set(norm, toUpperCaseName(name));
    });

    const existingMap = new Map();
    const searchBatchSize = 100; // Her batch'te max 100 dosya ara
    
    // Batch halinde dosya araması yap — memory'de tüm kayıtları yükleme
    for (let i = 0; i < fileNames.length; i += searchBatchSize) {
      const searchBatch = fileNames.slice(i, i + searchBatchSize);
      const searchNorms = searchBatch.map(normalizeFilename);

      console.log(`[INFO] Batch ${Math.floor(i / searchBatchSize) + 1}: ${searchBatch.length} dosya aranıyor...`);

      // Tüm kayıtları çek (şube filter'i varsa daha az olur)
      let allBatchRecords = [];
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
          allBatchRecords.push(...recordBatch);
          skip += fetchBatchSize;
          if (recordBatch.length < fetchBatchSize) hasMore = false;
        }
      }

      // Sadece bu search batch'e uyan dosyaları ekle
      allBatchRecords.forEach(record => {
        if (record.file_name) {
          const normalized = normalizeFilename(record.file_name);
          if (searchNorms.includes(normalized) && !existingMap.has(normalized)) {
            existingMap.set(normalized, toUpperCaseName(record.file_name));
          }
        }
      });

      // Eğer tüm aranan dosyalar bulunduysa, geri kalan batch'leri atla
      if (existingMap.size === normalizedMap.size) {
        console.log(`[INFO] Tüm dosyalar bulundu, ara işlemi durduruldu`);
        break;
      }
    }

    const found = fileNames.filter(f => existingMap.has(normalizeFilename(f)));
    const existingOriginal = found.map(f => existingMap.get(normalizeFilename(f)));

    console.log(`[INFO] İstenen: ${fileNames.length}, Bulunan: ${existingOriginal.length}`);

    return Response.json({ existing_file_names: existingOriginal });
  } catch (error) {
    console.error('getExistingFileNames error:', error?.message || error);
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
});