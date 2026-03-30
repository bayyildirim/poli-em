import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeFilename = (name) => {
  if (!name) return '';
  let normalized = String(name).trim().toLowerCase();
  // Sadece Türkçe karakterleri kaldır, diğerleri koru (watcher.py ile uyumlu)
  normalized = normalized.replace(/ş/g, 's')
                         .replace(/ğ/g, 'g')
                         .replace(/ü/g, 'u')
                         .replace(/ö/g, 'o')
                         .replace(/ı/g, 'i')
                         .replace(/ç/g, 'c');
  return normalized;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  const message = String(error?.response?.data?.message || error?.response?.data?.detail || error?.message || '').toLowerCase();
  return error?.response?.status === 429 || message.includes('rate limit');
};

const withRateLimitRetry = async (operation, label) => {
  let lastError;

  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (!isRateLimitError(error) || attempt === 7) {
        throw error;
      }

      const delay = 2000 * (attempt + 1);
      console.warn(`${label} rate limit, retrying in ${delay}ms`);
      await wait(delay);
    }
  }

  throw lastError;
};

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

    const normalizedFileName = normalizeFilename(fileName);

    const branches = await withRateLimitRetry(
      () => base44.asServiceRole.entities.Branch.filter({ id: branchId }),
      'Branch lookup'
    );
    const branch = branches[0];

    if (!branch) {
      return Response.json({ error: 'Şube bulunamadı' }, { status: 404 });
    }

    const fileSize = file.size;
    const existing = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name: normalizedFileName }, null, 1),
      'Duplicate check'
    );

    if (existing.length > 0) {
      const existingRecord = existing[0];
      // Dosya boyutu aynıysa atla, farklıysa güncelle
      if (existingRecord.file_size === fileSize) {
        return Response.json({
          success: true,
          skipped: true,
          message: 'Dosya sistemde zaten mevcut, atlandı.',
          record_id: existingRecord.id,
        });
      }
      
      // Dosya değişmişse, file_url'i güncelle ve reprocess et
      const { file_url } = await withRateLimitRetry(
        () => base44.asServiceRole.integrations.Core.UploadFile({ file }),
        'File upload'
      );
      
      await withRateLimitRetry(
        () => base44.asServiceRole.entities.PolicyRecord.update(existingRecord.id, {
          file_url,
          file_size: fileSize,
          extraction_status: 'pending',
          extraction_error: null
        }),
        'Update record'
      );
      
      return Response.json({
        success: true,
        updated: true,
        message: 'Dosya değiştirildi, yeniden işleme alındı.',
        record_id: existingRecord.id,
      });
    }

    const { file_url } = await withRateLimitRetry(
      () => base44.asServiceRole.integrations.Core.UploadFile({ file }),
      'File upload'
    );

    const record = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.create({
        branch_id: branchId,
        branch_name: branch.name,
        file_name: normalizedFileName,
        file_url,
        extraction_status: 'pending',
        uploaded_by: 'watcher-agent',
      }),
      'Policy record create'
    );

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdf error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});