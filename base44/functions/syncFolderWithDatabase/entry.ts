import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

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
    }

    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000);

    const results = {
      added: 0,
      removed: 0,
      details: []
    };

    const branchId = body.branch_id || null;

    if (body.folder_files && Array.isArray(body.folder_files)) {
      const folderFileNames = new Set(body.folder_files.map(f => String(f).toLowerCase()));

      // Şube bazlı filtrele — branch_id varsa sadece o şubenin kayıtlarını kontrol et
      const recordsToCheck = branchId
        ? allRecords.filter(r => r.branch_id === branchId)
        : allRecords;

      for (const record of recordsToCheck) {
         if (!record.file_name) continue;
         
         const normalizedName = record.file_name.trim().toLowerCase();
         if (!folderFileNames.has(normalizedName)) {
           await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
           results.removed++;
           results.details.push(`Silindi: ${record.file_name} (Klasörde bulunamadı, şube: ${record.branch_name || record.branch_id})`);
         }
       }
    } else {
      const recordsToCheck = branchId
        ? allRecords.filter(r => r.branch_id === branchId)
        : allRecords;

      for (const record of recordsToCheck) {
        if (!record.file_url) continue;
        if (record.is_approved_template) continue;
        
        try {
          const headResponse = await fetch(record.file_url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
          if (!headResponse.ok && headResponse.status === 404) {
            await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
            results.removed++;
            results.details.push(`Silindi: ${record.file_name} (Dosya erişilemez)`);
          }
        } catch (_) {}
      }
    }

    return Response.json({
      success: true,
      message: 'Klasör senkronizasyonu tamamlandı',
      added: results.added,
      removed: results.removed,
      details: results.details
    });
  } catch (error) {
    console.error('Sync error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});