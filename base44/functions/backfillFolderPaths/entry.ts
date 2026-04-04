import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const MONTHS_TR = ['OCAK','ŞUBAT','MART','NİSAN','MAYIS','HAZİRAN','TEMMUZ','AĞUSTOS','EYLÜL','EKİM','KASIM','ARALIK'];
const extractMonthName = (folderName) => {
  if (!folderName) return null;
  const upper = folderName.toLocaleUpperCase('tr-TR');
  for (const m of MONTHS_TR) {
    if (upper.includes(m)) return m;
  }
  return null;
};

const withRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      if (status !== 429 && status !== 502 || attempt === maxAttempts - 1) throw error;
      await wait(2000 * (attempt + 1));
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const batchSize = body.batch_size || 50;
    const mode = body.mode || 'fill';

    // Branch bilgilerini al
    const branches = await withRetry(() => base44.asServiceRole.entities.Branch.list());

    // Branch base path son parçalarını ve tam yollarını topla
    const branchBaseLastParts = new Set();
    const branchBasePaths = [];
    for (const branch of branches) {
      if (branch.folder_paths && branch.folder_paths.length > 0) {
        for (const fp of branch.folder_paths) {
          const normalized = fp.replace(/[/\\]+$/, '');
          branchBasePaths.push(normalized);
          const parts = normalized.split(/[/\\]/).filter(Boolean);
          if (parts.length > 0) branchBaseLastParts.add(parts[parts.length - 1]);
        }
      }
    }

    // Devam çağrıları - _pending_ids
    if (body._pending_ids && body._pending_ids.length > 0) {
      const items = body._pending_ids;
      const end = Math.min(batchSize, items.length);
      let updated = 0;
      for (let i = 0; i < end; i++) {
        const item = items[i];
        if (item.newFP !== undefined) {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.id, { folder_path: item.newFP }));
          updated++;
          if (updated % 10 === 0) await wait(300);
        }
      }
      const remaining = items.slice(end);
      return Response.json({
        success: true, mode,
        processed_in_this_batch: end, updated_in_this_batch: updated,
        remaining: remaining.length, done: remaining.length <= 0,
        _pending_ids: remaining.length > 0 ? remaining : [],
        total_needs_update: body._total || 0
      });
    }

    // Tüm kayıtları al
    let allRecords = [];
    let skip = 0;
    let hasMore = true;
    while (hasMore) {
      const batch = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 500, skip));
      if (!batch || batch.length === 0) hasMore = false;
      else { allRecords.push(...batch); skip += 500; if (batch.length < 500) hasMore = false; }
    }

    // folder_path'ten ay ismini çıkar
    const toMonthName = (folderPath) => {
      if (!folderPath) return null;
      const normalizedFolder = folderPath.replace(/\\/g, '/');

      // Tam yol ise son parçayı bul
      const isFullPath = folderPath.includes('\\') || (folderPath.includes('/') && folderPath.length > 40);
      let folderName = folderPath;
      
      if (isFullPath) {
        // Branch base path'leriyle eşleştir
        for (const basePath of branchBasePaths) {
          const normalizedBase = basePath.replace(/\\/g, '/');
          if (normalizedFolder.toLowerCase().startsWith(normalizedBase.toLowerCase() + '/')) {
            const relative = normalizedFolder.slice(normalizedBase.length + 1);
            if (relative) {
              folderName = relative.split('/').filter(Boolean)[0];
              break;
            }
          }
          const baseParts = normalizedBase.split('/').filter(Boolean);
          const folderParts = normalizedFolder.split('/').filter(Boolean);
          const baseLastPart = baseParts[baseParts.length - 1]?.toLowerCase();
          const baseIdx = folderParts.findIndex(p => p.toLowerCase() === baseLastPart);
          if (baseIdx >= 0 && baseIdx < folderParts.length - 1) {
            folderName = folderParts[baseIdx + 1];
            break;
          }
        }
        if (folderName === folderPath) {
          const parts = normalizedFolder.split('/').filter(Boolean);
          folderName = parts[parts.length - 1] || folderPath;
        }
      }

      // Klasör adından baştaki numara- ve sondaki yılı kaldır (ör: "04-KAĞAN NİSAN 2026" → "KAĞAN NİSAN")
      let cleaned = folderName.replace(/^\d+[-\s]*/, '').replace(/\s*\d{4}\s*$/, '').trim();
      if (cleaned) return cleaned;
      // Fallback: ay ismini çıkar
      const month = extractMonthName(folderName);
      return month || null;
    };

    if (mode === 'reset') {
      // Reset: branch ana klasör adıyla eşleşen folder_path'leri null'a çevir
      // VE tam yollu olanları kısalt
      const toUpdate = [];
      for (const r of allRecords) {
        if (!r.folder_path) continue;

        // Zaten kısa formatta mı? (ay ismi içeriyor ve tam yol değil)
        const fpUpper = r.folder_path.toLocaleUpperCase('tr-TR');
        const hasMonth = MONTHS_TR.some(m => fpUpper.includes(m));
        const isFullPath = r.folder_path.includes('/') || r.folder_path.includes('\\');
        if (hasMonth && !isFullPath) continue;

        // Ay ismini çıkar
        const month = toMonthName(r.folder_path);
        if (month) {
          toUpdate.push({ id: r.id, newFP: month });
        } else {
          // Ay bulunamadı → null yap (branch ana klasör adı gibi durumlar)
          toUpdate.push({ id: r.id, newFP: null });
        }
      }

      if (toUpdate.length === 0) {
        return Response.json({ success: true, mode: 'reset', total_needs_update: 0, done: true, message: 'Düzeltilecek kayıt yok.' });
      }

      const end = Math.min(batchSize, toUpdate.length);
      let updated = 0;
      for (let i = 0; i < end; i++) {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(toUpdate[i].id, { folder_path: toUpdate[i].newFP }));
        updated++;
        if (updated % 10 === 0) await wait(300);
      }
      const remaining = toUpdate.slice(end);
      return Response.json({
        success: true, mode: 'reset',
        total_needs_update: toUpdate.length,
        processed_in_this_batch: end, updated_in_this_batch: updated,
        remaining: remaining.length, done: remaining.length <= 0,
        _pending_ids: remaining.length > 0 ? remaining : [],
        _total: toUpdate.length
      });
    }

    // Fill modu: tam yolları ay ismine dönüştür
    const toUpdate = [];
    for (const r of allRecords) {
      if (!r.folder_path) continue;
      const fpUpper2 = r.folder_path.toLocaleUpperCase('tr-TR');
      const hasMonth2 = MONTHS_TR.some(m => fpUpper2.includes(m));
      const isFullPath2 = r.folder_path.includes('/') || r.folder_path.includes('\\');
      if (hasMonth2 && !isFullPath2) continue;
      const month = toMonthName(r.folder_path);
      if (month && month !== r.folder_path) {
        toUpdate.push({ id: r.id, newFP: month });
      }
    }

    if (toUpdate.length === 0) {
      return Response.json({ success: true, mode: 'fill', total_needs_update: 0, done: true, message: 'Kısaltılacak folder_path bulunamadı.' });
    }

    const end = Math.min(batchSize, toUpdate.length);
    let updated = 0;
    for (let i = 0; i < end; i++) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(toUpdate[i].id, { folder_path: toUpdate[i].newFP }));
      updated++;
      if (updated % 10 === 0) await wait(300);
    }
    const remaining = toUpdate.slice(end);
    return Response.json({
      success: true, mode: 'fill',
      total_needs_update: toUpdate.length,
      processed_in_this_batch: end, updated_in_this_batch: updated,
      remaining: remaining.length, done: remaining.length <= 0,
      _pending_ids: remaining.length > 0 ? remaining : [],
      _total: toUpdate.length
    });
  } catch (error) {
    console.error('backfillFolderPaths error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});