import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

function upperFileName(name) {
  return String(name || '').trim().toUpperCase();
}

Deno.serve(async (req) => {
  try {
    const incomingToken = req.headers.get('x-watcher-token');
    const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
    if (!secretToken || incomingToken !== secretToken) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await req.formData();
    const branchId = String(formData.get('branch_id') || '').trim();
    const folderPath = String(formData.get('folder_path') || '').trim();
    const file = formData.get('file');
    if (!branchId || !(file instanceof File) || !file.name) {
      return Response.json({ error: 'branch_id and file are required' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);
    const branches = await base44.asServiceRole.entities.Branch.filter({ id: branchId });
    const branch = branches[0];
    if (!branch) {
      return Response.json({ error: 'Branch not found' }, { status: 404 });
    }

    const fileName = upperFileName(file.name);
    const duplicates = await base44.asServiceRole.entities.PolicyRecord.filter({ file_name: fileName }, null, 1);
    if (duplicates.length > 0) {
      return Response.json({ success: true, skipped: true, record_id: duplicates[0].id });
    }

    const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file });
    const record = await base44.asServiceRole.entities.PolicyRecord.create({
      branch_id: branchId,
      branch_name: branch.name,
      file_name: fileName,
      folder_path: folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath,
      file_url,
      extraction_status: 'pending',
      uploaded_by: 'watcher-agent'
    });

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdfV3 error:', error?.message || error);
    return Response.json({ error: error?.message || 'Upload failed' }, { status: 500 });
  }
});