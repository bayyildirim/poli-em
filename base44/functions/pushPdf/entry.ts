import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// This endpoint is called by the local Python watcher script.
// Auth: shared secret passed as X-Agent-Token header.

Deno.serve(async (req) => {
  const agentToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incoming = req.headers.get('x-agent-token');

  if (!agentToken || incoming !== agentToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { branch_id, file_name, file_base64 } = body;

  if (!branch_id || !file_name || !file_base64) {
    return Response.json({ error: 'Eksik parametreler: branch_id, file_name, file_base64 gerekli' }, { status: 400 });
  }

  try {
    // Fetch branch
    const branches = await base44.asServiceRole.entities.Branch.filter({ id: branch_id });
    const branch = branches[0];

    if (!branch) {
      return Response.json({ error: 'Şube bulunamadı' }, { status: 404 });
    }

    // Check if file already exists for this branch
    const existing = await base44.asServiceRole.entities.PolicyRecord.filter({
      branch_id,
      file_name,
    });

    if (existing.length > 0) {
      return Response.json({ 
        success: true, 
        message: 'Dosya zaten yüklenmiş',
        record_id: existing[0].id 
      });
    }

    // Convert base64 to File
    const binaryStr = atob(file_base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    // Create FormData and upload
    const formData = new FormData();
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const file = new File([blob], file_name, { type: 'application/pdf' });
    formData.append('file', file);

    const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file: file });

    // Create policy record WITHOUT company_id and policy_type_id (will be auto-detected)
    const record = await base44.asServiceRole.entities.PolicyRecord.create({
      branch_id,
      branch_name: branch.name,
      file_name,
      file_url,
      extraction_status: 'pending',
      uploaded_by: 'watcher-agent',
    });

    // Trigger extraction (will auto-detect company and policy type from PDF)
    base44.asServiceRole.functions.invoke('extractPdfData', {
      record_id: record.id,
      file_url,
    }).catch(console.error);

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdf error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});