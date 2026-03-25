import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  try {
    const contentType = req.headers.get('content-type') || '';
    let branchId = '';
    let file = null;
    let fileName = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      branchId = String(formData.get('branch_id') || '').trim();
      const uploadedFile = formData.get('file');
      if (uploadedFile instanceof File) {
        file = uploadedFile;
        fileName = uploadedFile.name;
      }
    } else {
      const body = await req.json();
      branchId = String(body.branch_id || '').trim();
      fileName = String(body.file_name || '').trim();
      const fileBase64 = body.file_base64;

      if (fileBase64 && fileName) {
        const binaryStr = atob(fileBase64);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        file = new File([new Blob([bytes], { type: 'application/pdf' })], fileName, { type: 'application/pdf' });
      }
    }

    if (!branchId || !file || !fileName) {
      return Response.json({ error: 'Eksik parametreler: branch_id ve file gerekli' }, { status: 400 });
    }

    const branches = await base44.asServiceRole.entities.Branch.filter({ id: branchId });
    const branch = branches[0];

    if (!branch) {
      return Response.json({ error: 'Şube bulunamadı' }, { status: 404 });
    }

    const existing = await base44.asServiceRole.entities.PolicyRecord.filter({
      branch_id: branchId,
      file_name: fileName,
    });

    if (existing.length > 0) {
      return Response.json({
        success: true,
        message: 'Dosya zaten yüklenmiş',
        record_id: existing[0].id,
      });
    }

    const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file });

    const record = await base44.asServiceRole.entities.PolicyRecord.create({
      branch_id: branchId,
      branch_name: branch.name,
      file_name: fileName,
      file_url,
      extraction_status: 'pending',
      uploaded_by: 'watcher-agent',
    });

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdf error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});