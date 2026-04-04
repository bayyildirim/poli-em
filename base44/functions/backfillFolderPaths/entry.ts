import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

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
    const mode = body.mode || 'fill'; // 'fill' veya 'reset'

    // Reset modu: branch ana klasör adıyla doldurulmuş (yanlış) folder_path'leri sıfırla
    if (mode === 'reset') {
      // Branch ana klasör son parçalarını bul
      const branches = await withRetry(() => base44.asServiceRole.entities.Branch.list());
      const branchFolderNames = new Set();
      for (const branch of branches) {
        if (branch.folder_paths && branch.folder_paths.length > 0) {
          const fullPath = branch.folder_paths[0];
          const parts = fullPath.split(/[/\\]/).filter(Boolean);
          if (parts.length > 0) branchFolderNames.add(parts[parts.length - 1]);
        }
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

      // folder_path == branch ana klasör adı olanları bul
      const toReset = allRecords.filter(r => r.folder_path && branchFolderNames.has(r.folder_path));

      if (body._pending_ids && body._pending_ids.length > 0) {
        const ids = body._pending_ids;
        const end = Math.min(batchSize, ids.length);
        let resetCount = 0;
        for (let i = 0; i < end; i++) {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(ids[i], { folder_path: null }));
          resetCount++;
          if (resetCount % 10 === 0) await wait(300);
        }
        const remaining = ids.slice(end);
        return Response.json({
          success: true, mode: 'reset',
          processed_in_this_batch: end, updated_in_this_batch: resetCount,
          remaining: remaining.length, done: remaining.length <= 0,
          _pending_ids: remaining.length > 0 ? remaining : [],
          total_needs_update: body._total || toReset.length
        });
      }

      const ids = toReset.map(r => r.id);
      const end = Math.min(batchSize, ids.length);
      let resetCount = 0;
      for (let i = 0; i < end; i++) {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(ids[i], { folder_path: null }));
        resetCount++;
        if (resetCount % 10 === 0) await wait(300);
      }
      const remaining = ids.slice(end);
      return Response.json({
        success: true, mode: 'reset',
        total_needs_update: ids.length,
        processed_in_this_batch: end, updated_in_this_batch: resetCount,
        remaining: remaining.length, done: remaining.length <= 0,
        _pending_ids: remaining.length > 0 ? remaining : [],
        _total: ids.length
      });
    }

    // Fill modu: pushPdf'den gelen gerçek folder_path'ten son parçayı yaz
    // Bu mod artık SADECE pushPdf'den gelmiş tam yolları kısaltır
    // Branch ana klasör adını yazmaz
    
    if (body._pending_ids && body._pending_ids.length > 0) {
      const pendingItems = body._pending_ids;
      const end = Math.min(batchSize, pendingItems.length);
      let updated = 0;

      for (let i = 0; i < end; i++) {
        const item = pendingItems[i];
        if (item.fp) {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.id, { folder_path: item.fp }));
          updated++;
          if (updated % 10 === 0) await wait(300);
        }
      }

      const remainingItems = pendingItems.slice(end);
      return Response.json({
        success: true, mode: 'fill',
        processed_in_this_batch: end, updated_in_this_batch: updated,
        remaining: remainingItems.length, done: remainingItems.length <= 0,
        _pending_ids: remainingItems.length > 0 ? remainingItems : [],
        total_needs_update: body._total || 0
      });
    }

    // İlk çağrı: tam yollu folder_path'leri kısalt
    const branches = await withRetry(() => base44.asServiceRole.entities.Branch.list());
    const branchBasePaths = [];
    for (const branch of branches) {
      if (branch.folder_paths && branch.folder_paths.length > 0) {
        branchBasePaths.push(branch.folder_paths[0].replace(/[/\\]+$/, ''));
      }
    }

    let allRecords = [];
    let skip = 0;
    let hasMore = true;
    while (hasMore) {
      const batch = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 500, skip));
      if (!batch || batch.length === 0) hasMore = false;
      else { allRecords.push(...batch); skip += 500; if (batch.length < 500) hasMore = false; }
    }

    // Tam Windows yolu olan folder_path'leri bul ve kısalt
    const needsShorten = allRecords
      .filter(r => r.folder_path && (r.folder_path.includes('\\') || r.folder_path.includes('/')))
      .map(r => {
        const parts = r.folder_path.split(/[/\\]/).filter(Boolean);
        const lastPart = parts.length > 0 ? parts[parts.length - 1] : r.folder_path;
        return { id: r.id, fp: lastPart };
      });

    if (needsShorten.length === 0) {
      return Response.json({
        success: true, mode: 'fill',
        total_needs_update: 0, done: true,
        message: 'Kısaltılacak folder_path bulunamadı.'
      });
    }

    const end = Math.min(batchSize, needsShorten.length);
    let updated = 0;
    for (let i = 0; i < end; i++) {
      const item = needsShorten[i];
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.id, { folder_path: item.fp }));
      updated++;
      if (updated % 10 === 0) await wait(300);
    }

    const remainingItems = needsShorten.slice(end);
    return Response.json({
      success: true, mode: 'fill',
      total_needs_update: needsShorten.length,
      processed_in_this_batch: end, updated_in_this_batch: updated,
      remaining: remainingItems.length, done: remainingItems.length <= 0,
      _pending_ids: remainingItems.length > 0 ? remainingItems : [],
      _total: needsShorten.length
    });
  } catch (error) {
    console.error('backfillFolderPaths error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});