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

    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    
    if (body.folder_files && Array.isArray(body.folder_files)) {
      const folderFileNames = new Set(body.folder_files.map(f => String(f).toLowerCase()));

      const recordsToDelete = [];
      for (const record of allRecords) {
         if (!record.file_name) continue;
         const normalizedName = record.file_name.trim().toLowerCase();
         if (!folderFileNames.has(normalizedName)) {
           recordsToDelete.push(record);
         }
      }

      // Delete in chunks of 50 to avoid rate limits and timeouts
      const chunkSize = 50;
      for (let i = 0; i < recordsToDelete.length; i += chunkSize) {
        const chunk = recordsToDelete.slice(i, i + chunkSize);
        await Promise.all(chunk.map(async (record) => {
          try {
            await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
            results.removed++;
            results.details.push(`Silindi: ${record.file_name} (Klasörde bulunamadı)`);
          } catch (err) {
            console.error('Delete failed for', record.id, err);
          }
        }));
        // Small delay between chunks
        if (i + chunkSize < recordsToDelete.length) await wait(50);
      }
    } else {
      const recordsToCheck = allRecords.filter(r => r.file_url);
      const chunkSize = 10;
      
      for (let i = 0; i < recordsToCheck.length; i += chunkSize) {
        const chunk = recordsToCheck.slice(i, i + chunkSize);
        await Promise.all(chunk.map(async (record) => {
          try {
            const headResponse = await fetch(record.file_url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
            if (!headResponse.ok && headResponse.status === 404) {
              await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
              results.removed++;
              results.details.push(`Silindi: ${record.file_name} (Dosya erişilemez)`);
            }
          } catch (_) {}
        }));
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