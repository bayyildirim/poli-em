import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

const months = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

function getFolderLabel(folderPath) {
  const lastPart = String(folderPath || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const upper = lastPart.toLocaleUpperCase('tr-TR');
  return months.find((month) => upper.includes(month)) || lastPart;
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
      return Response.json({ error: 'branch_id ve file gerekli' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);
    const fileName = file.name.trim().toUpperCase();
    const [branches, duplicates] = await Promise.all([
      base44.asServiceRole.entities.Branch.filter({ id: branchId }),
      base44.asServiceRole.entities.PolicyRecord.filter({ file_name: fileName }, null, 1)
    ]);
    const branch = branches[0];
    if (!branch) {
      return Response.json({ error: 'Şube bulunamadı' }, { status: 404 });
    }
    if (duplicates.length > 0) {
      return Response.json({ success: true, skipped: true, message: 'Dosya sistemde zaten mevcut, atlandı.' });
    }

    const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file });
    const record = await base44.asServiceRole.entities.PolicyRecord.create({
      branch_id: branchId,
      branch_name: branch.name,
      file_name: fileName,
      folder_path: getFolderLabel(folderPath),
      file_url,
      extraction_status: 'pending',
      uploaded_by: 'watcher-agent'
    });

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdfV4 error:', error?.message || error);
    return Response.json({ error: error?.message || 'Upload failed' }, { status: 500 });
  }
});