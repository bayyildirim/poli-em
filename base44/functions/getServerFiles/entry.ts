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

// Bir şubenin TÜM kayıtlarını sayfalama ile çeker (şube 5000'i aşsa bile eksiksiz).
const fetchAllForBranch = async (base44, branchId) => {
  const PAGE = 5000;
  const all = [];
  let skip = 0;
  while (true) {
    const batch = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter(
        { branch_id: branchId }, '-created_date', PAGE, skip
      )
    );
    all.push(...batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
    await wait(150);
  }
  return all;
};

Deno.serve(async (req) => {
  const agentToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incoming = req.headers.get('x-watcher-token');

  if (!agentToken || incoming !== agentToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const base44 = createClientFromRequest(req);

    // TÜM kayıtları çek — şube bazlı çekim ile 10.000 genel listeleme sınırını aş.
    // (created_date üzerinde $lt/$gt çalışmıyor; global list() 5000'de kesiliyor.)
    // Her şube tek başına 5000'in altında olduğundan şube şube toplayınca tamamını alırız.
    const branches = await withRetry(() =>
      base44.asServiceRole.entities.Branch.list(null, 1000)
    );
    const seen = new Set();
    const records = [];

    for (const b of branches) {
      const branchRecs = await fetchAllForBranch(base44, b.id);
      let added = 0;
      for (const r of branchRecs) {
        if (!seen.has(r.id)) { seen.add(r.id); records.push(r); added++; }
      }
      console.log(`[getServerFiles] Şube "${b.name}": ${branchRecs.length} kayıt (${added} yeni), toplam: ${records.length}`);
      await wait(200);
    }

    // Şubesi olmayan (branch_id boş) kayıtları da ekle
    const noBranch = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: '' }, '-created_date', 5000)
    ).catch(() => []);
    for (const r of noBranch) {
      if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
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
      return {
        name: normalizedName,
        folder: folder,
        branch_name: r.branch_name || '',
        branch_id: r.branch_id || ''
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
      files_with_folders: files.map(f => ({ name: f.name, folder: f.folder, branch: f.branch_name, branch_id: f.branch_id })),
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