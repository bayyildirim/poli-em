import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const branchName = body.branch_name || '';
  const folderName = body.folder_name || '';

  const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000);

  // Filter by branch and folder
  const filtered = records.filter(r => {
    if (branchName && r.branch_name !== branchName) return false;
    if (folderName) {
      const rFolder = (r.folder_path || '').split(/[/\\]/).filter(Boolean).pop() || '';
      if (rFolder.toLocaleLowerCase('tr-TR') !== folderName.toLocaleLowerCase('tr-TR')) return false;
    }
    return true;
  });

  // Group by file_name
  const byName = {};
  for (const r of filtered) {
    const name = (r.file_name || '').trim();
    if (!byName[name]) byName[name] = [];
    byName[name].push({
      id: r.id,
      file_name: r.file_name,
      created_date: r.created_date,
      folder_path: r.folder_path,
      extraction_status: r.extraction_status,
    });
  }

  const duplicates = Object.entries(byName)
    .filter(([, arr]) => arr.length > 1)
    .map(([name, arr]) => ({ file_name: name, count: arr.length, records: arr }));

  const uniqueCount = Object.keys(byName).length;

  return Response.json({
    total_records: filtered.length,
    unique_file_names: uniqueCount,
    duplicate_groups: duplicates.length,
    extra_records: filtered.length - uniqueCount,
    duplicates,
  });
});