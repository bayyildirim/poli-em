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
      const delay = 1500 * (attempt + 1);
      console.warn(`Attempt ${attempt + 1} failed (${status}), retrying in ${delay}ms...`);
      await wait(delay);
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  try {
    const watcherToken = req.headers.get('x-watcher-token');
    const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
    const isWatcher = !!secretToken && watcherToken === secretToken;

    if (!isWatcher) {
      const user = await base44.auth.me();
      if (!user) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
      if (user.role !== 'admin') {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    // Tüm kayıtları pagination ile çek (5000 sınırını aş)
    const allRecords = [];
    let skip = 0;
    const batchSize = 500;
    let hasMore = true;

    while (hasMore) {
      const batch = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.list(null, batchSize, skip)
      );
      if (!batch || batch.length === 0) {
        hasMore = false;
      } else {
        allRecords.push(...batch);
        skip += batchSize;
        if (batch.length < batchSize) hasMore = false;
      }
    }

    console.log(`[SYNC] Toplam ${allRecords.length} kayıt çekildi`);

    const results = {
      removed: 0,
      details: [],
      checked: 0,
      total_records: allRecords.length,
    };

    const branchId = body.branch_id || null;

    if (body.folder_files && Array.isArray(body.folder_files)) {
      const folderFileNames = new Set(body.folder_files.map(f => String(f).trim().toLowerCase()));

      // Şube bazlı filtrele
      const recordsToCheck = branchId
        ? allRecords.filter(r => r.branch_id === branchId)
        : allRecords;

      results.checked = recordsToCheck.length;
      console.log(`[SYNC] ${branchId ? 'Şube ' + branchId : 'Tüm şubeler'}: ${recordsToCheck.length} kayıt kontrol edilecek, diskte ${folderFileNames.size} dosya`);

      for (const record of recordsToCheck) {
        if (!record.file_name) continue;
        // Onaylı şablonları silme
        if (record.is_approved_template) continue;

        const normalizedName = record.file_name.trim().toLowerCase();
        if (!folderFileNames.has(normalizedName)) {
          try {
            await withRetry(() => base44.asServiceRole.entities.PolicyRecord.delete(record.id));
            results.removed++;
            results.details.push(`Silindi: ${record.file_name} (şube: ${record.branch_name || record.branch_id})`);
            console.log(`[SYNC-DELETE] ${record.file_name} (${record.branch_name})`);
            // Rate limit koruması
            if (results.removed % 5 === 0) await wait(500);
          } catch (e) {
            console.error(`[SYNC-DELETE-ERR] ${record.file_name}: ${e.message}`);
          }
        }
      }

      console.log(`[SYNC] Tamamlandı: ${results.removed} kayıt silindi`);
    } else {
      // URL bazlı kontrol (eski yöntem, folder_files gönderilmezse)
      const recordsToCheck = branchId
        ? allRecords.filter(r => r.branch_id === branchId)
        : allRecords;

      results.checked = recordsToCheck.length;

      for (const record of recordsToCheck) {
        if (!record.file_url) continue;
        if (record.is_approved_template) continue;

        try {
          const headResponse = await fetch(record.file_url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
          if (!headResponse.ok && headResponse.status === 404) {
            await withRetry(() => base44.asServiceRole.entities.PolicyRecord.delete(record.id));
            results.removed++;
            results.details.push(`Silindi: ${record.file_name} (Dosya erişilemez)`);
          }
        } catch (_) {}
      }
    }

    return Response.json({
      success: true,
      message: 'Klasör senkronizasyonu tamamlandı',
      removed: results.removed,
      checked: results.checked,
      total_records: results.total_records,
      details: results.details,
    });
  } catch (error) {
    console.error('Sync error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});