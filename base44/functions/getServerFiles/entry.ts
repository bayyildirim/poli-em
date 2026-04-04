import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const agentToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incoming = req.headers.get('x-watcher-token');

  if (!agentToken || incoming !== agentToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const base44 = createClientFromRequest(req);

    // Sunucuda kayıtlı tüm dosyaları getir
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000);
    const files = records.filter(r => r.file_name).map(r => {
      let folder = r.folder_path || '';
      // Tam yoldan son klasör adını çıkar
      if (folder.includes('/') || folder.includes('\\')) {
        const parts = folder.replace(/\\/g, '/').split('/').filter(Boolean);
        folder = parts[parts.length - 1] || folder;
      }
      // "04-KAĞAN NİSAN 2026" → "KAĞAN NİSAN" (baştaki numara- ve sondaki yıl kaldırılır)
      folder = folder.replace(/^\d+-\s*/, '').replace(/\s*\d{4}\s*$/, '').trim();
      return {
        name: r.file_name.trim().toUpperCase(),
        folder: folder,
        branch_name: r.branch_name || ''
      };
    });
    const nullCount = records.filter(r => !r.file_name).length;

    console.log(`[getServerFiles] Total records: ${records.length}, Files: ${files.length}, Null: ${nullCount}`);

    return Response.json({ 
      files: files.map(f => f.name),
      files_with_folders: files.map(f => ({ name: f.name, folder: f.folder, branch: f.branch_name })),
      count: files.length,
      debug: { total_records: records.length, null_file_names: nullCount }
    });
  } catch (error) {
    console.error('getServerFiles error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});