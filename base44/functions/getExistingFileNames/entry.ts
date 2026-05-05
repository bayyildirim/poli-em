import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const normalizeFilename = (name) => {
  if (!name) return '';
  return name.trim().replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i').toLowerCase();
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
          
          const upperNorm = normalizeFilename(toUpperCaseName(record.file_name));
          if (!serverFileNames.has(upperNorm)) {
            serverFileNames.set(upperNorm, toUpperCaseName(record.file_name));
          }
        }
      }
    };

    // Strategy proven in loadAllPolicyRecords: newest-first + oldest-first + middle-range
    const newestFirst = await withRetry(() =>
      branchId
        ? base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: branchId }, '-created_date', BATCH)
        : base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH)
    );
    addRecords(newestFirst);

    // Sadece newest 5000 yetmiyorsa oldest çekiyoruz (DB > 5000 ise)
    if (newestFirst.length === BATCH) {
      await wait(500);
      const oldestFirst = await withRetry(() =>
        branchId
          ? base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: branchId }, 'created_date', BATCH)
          : base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH)
      );
      addRecords(oldestFirst);

      // Middle range: sadece newest + oldest birleşimi tüm DB'yi kapsamıyorsa gerekli
      // (yani toplam kayıt > 10000 ise) — 5682 kayıt için bu adım gereksiz, atla
      const totalUnique = serverFileNames.size;
      if (totalUnique >= BATCH * 2 - 100) {
        const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
        const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
        if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
          await wait(500);
          try {
            const middleFilter = { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } };
            if (branchId) middleFilter.branch_id = branchId;
            const middleBatch = await withRetry(() =>
              base44.asServiceRole.entities.PolicyRecord.filter(middleFilter, '-created_date', BATCH)
            );
            addRecords(middleBatch);
            console.log(`[INFO] Middle-range: ${middleBatch.length}`);
          } catch (e) {
            console.warn(`[INFO] Middle range failed: ${e.message}`);
          }
        }
      }
    }

    console.log(`[INFO] Sunucuda toplam ${serverFileNames.size} benzersiz dosya yüklendi`);

    // İstenen dosya adlarını set üzerinden kontrol et
    const existingOriginal = [];
    for (const name of fileNames) {
      const norm = normalizeFilename(name);
      const upperNorm = normalizeFilename(toUpperCaseName(name));
      
      if (serverFileNames.has(norm)) {
        existingOriginal.push(serverFileNames.get(norm));
      } else if (serverFileNames.has(upperNorm)) {
        existingOriginal.push(serverFileNames.get(upperNorm));
      }
    }
    
    // Geri dönen listeyi unique yap (aynı dosyayı upper/lower kontrolünde çift atmamak için)
    const uniqueExisting = [...new Set(existingOriginal)];

    console.log(`[INFO] İstenen: ${fileNames.length}, Bulunan: ${uniqueExisting.length}`);
    
    // Asıl adlar ile kontrol için orijinal talebi de geri dönen listeye ekleyelim ki Watcher eşleştirebilsin
    const resultNames = [...new Set([...uniqueExisting, ...fileNames.filter(name => {
      const norm = normalizeFilename(name);
      const upperNorm = normalizeFilename(toUpperCaseName(name));
      return serverFileNames.has(norm) || serverFileNames.has(upperNorm);
    })])];

    return Response.json({ existing_file_names: resultNames });
  } catch (error) {
    console.error('getExistingFileNames error:', error?.message || error);
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
});