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

    // Devam çağrısı mı?
    if (body._pending_ids && body._pending_ids.length > 0) {
      const pendingIds = body._pending_ids;
      const branchFolderMap = body._branch_folder_map || {};
      const end = Math.min(batchSize, pendingIds.length);
      let updated = 0;

      for (let i = 0; i < end; i++) {
        const item = pendingIds[i];
        const folderPath = branchFolderMap[item.bid];
        if (folderPath) {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.id, { folder_path: folderPath }));
          updated++;
          if (updated % 10 === 0) await wait(300);
        }
      }

      const remainingIds = pendingIds.slice(end);
      return Response.json({
        success: true,
        processed_in_this_batch: end,
        updated_in_this_batch: updated,
        remaining: remainingIds.length,
        done: remainingIds.length <= 0,
        _pending_ids: remainingIds.length > 0 ? remainingIds : [],
        _branch_folder_map: remainingIds.length > 0 ? branchFolderMap : undefined,
        message: remainingIds.length <= 0
          ? `Tamamlandı! Bu batch'te ${updated} kayıt güncellendi.`
          : `${end} kayıt işlendi (${updated} güncellendi), ${remainingIds.length} kaldı...`
      });
    }

    // İlk çağrı: Branch -> folder_path map oluştur (sadece son klasör adı)
    const branches = await withRetry(() => base44.asServiceRole.entities.Branch.list());
    const branchFolderMap = {};
    for (const branch of branches) {
      if (branch.folder_paths && branch.folder_paths.length > 0) {
        const fullPath = branch.folder_paths[0];
        const parts = fullPath.split(/[/\\]/).filter(Boolean);
        branchFolderMap[branch.id] = parts.length > 0 ? parts[parts.length - 1] : fullPath;
      }
    }

    // folder_path'i boş olan tüm PolicyRecord'ları al
    let allRecords = [];
    let skip = 0;
    let hasMore = true;
    while (hasMore) {
      const batch = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 500, skip));
      if (!batch || batch.length === 0) { hasMore = false; }
      else { allRecords.push(...batch); skip += 500; if (batch.length < 500) hasMore = false; }
    }

    const needsUpdate = allRecords
      .filter(r => !r.folder_path && r.branch_id && branchFolderMap[r.branch_id])
      .map(r => ({ id: r.id, bid: r.branch_id }));

    // İlk batch'i işle
    const end = Math.min(batchSize, needsUpdate.length);
    let updated = 0;
    for (let i = 0; i < end; i++) {
      const item = needsUpdate[i];
      const folderPath = branchFolderMap[item.bid];
      if (folderPath) {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(item.id, { folder_path: folderPath }));
        updated++;
        if (updated % 10 === 0) await wait(300);
      }
    }

    const remainingIds = needsUpdate.slice(end);
    return Response.json({
      success: true,
      total_needs_update: needsUpdate.length,
      processed_in_this_batch: end,
      updated_in_this_batch: updated,
      remaining: remainingIds.length,
      done: remainingIds.length <= 0,
      _pending_ids: remainingIds.length > 0 ? remainingIds : [],
      _branch_folder_map: remainingIds.length > 0 ? branchFolderMap : undefined,
      message: remainingIds.length <= 0
        ? `Tamamlandı! ${updated} kayıt güncellendi.`
        : `${end}/${needsUpdate.length} işlendi (${updated} güncellendi), ${remainingIds.length} kaldı...`
    });
  } catch (error) {
    console.error('backfillFolderPaths error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});