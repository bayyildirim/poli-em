import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  try {
    // Agent token kontrolü
    const agentToken = req.headers.get('X-Agent-Token');
    const envToken = Deno.env.get('AGENT_SECRET_TOKEN');
    
    if (!agentToken || agentToken !== envToken) {
      return Response.json({ error: 'Geçersiz agent token' }, { status: 401 });
    }

    // Get branches and all policy records
    const branches = await base44.asServiceRole.entities.Branch.list();
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000);

    const results = {
      added: 0,
      removed: 0,
      details: []
    };

    // If folderFiles provided (from Python script), use exact sync logic
    if (body.folder_files && Array.isArray(body.folder_files)) {
      const folderFileNames = new Set(body.folder_files.map(f => f.toLowerCase()));
      
      // Find and remove records that are not in the folder
      for (const record of allRecords) {
        if (!record.file_name) continue;
        if (!folderFileNames.has(record.file_name.toLowerCase())) {
          await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
          results.removed++;
          results.details.push(`Silindi: ${record.file_name} (Klasörde bulunamadı)`);
        }
      }
    } else {
      // Fallback: check if file URLs are accessible
      for (const record of allRecords) {
        if (record.file_url) {
          try {
            const headResponse = await fetch(record.file_url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
            if (!headResponse.ok && headResponse.status === 404) {
              await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
              results.removed++;
              results.details.push(`Silindi: ${record.file_name} (Dosya erişilemez)`);
            }
          } catch (e) {
            // Timeout or network error, skip
          }
        }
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
    console.error('Sync error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});