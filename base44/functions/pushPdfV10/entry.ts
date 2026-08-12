// pushPdfV10: Watcher'dan gelen PDF'leri yükler (upload-only, LEAN).
// Watcher zaten getExistingFileNames ile duplicate filtreliyor — sunucuda
// tekrar duplicate check yapmaya gerek yok. working_mode kontrolü de
// createPolicyRecord'a taşındı. Bu fonksiyon SADECE upload yapıp döner.
// Retry: max 2 deneme, sabit 500ms.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function toUpperCaseName(name) {
  if (!name) return '';
  return name.trim().toUpperCase();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error) {
  const message = String(error?.response?.data?.message || error?.response?.data?.detail || error?.message || '').toLowerCase();
  return error?.response?.status === 429 || message.includes('rate limit');
}

async function withRateLimitRetry(operation, label) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === 1) throw error;
      console.warn(`${label} rate limit, retrying in 500ms`);
      await wait(500);
    }
  }
  throw lastError;
}

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const dummyReq = new Request(req.url, { headers: req.headers });
  const base44 = createClientFromRequest(dummyReq);

  try {
    const contentType = req.headers.get('content-type') || '';
    let branchId = '';
    let file = null;
    let fileName = '';
    let folderPath = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      branchId = String(formData.get('branch_id') || '').trim();
      folderPath = String(formData.get('folder_path') || '').trim();
      const uploadedFile = formData.get('file');
      if (uploadedFile instanceof File) {
        file = uploadedFile;
        fileName = uploadedFile.name;
      }
    } else {
      const body = await req.json();
      branchId = String(body.branch_id || '').trim();
      folderPath = String(body.folder_path || '').trim();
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

    const upperFileName = toUpperCaseName(fileName);

    // SADECE Branch lookup (working_mode ve duplicate check createPolicyRecord'da).
    const branches = await withRateLimitRetry(
      () => base44.asServiceRole.entities.Branch.filter({ id: branchId }),
      'Branch lookup'
    );
    const branch = branches[0];
    if (!branch) {
      return Response.json({ error: 'Şube bulunamadı' }, { status: 404 });
    }

    // UPLOAD — bu fonksiyonun tek ağır adımı. Sonra hemen return.
    const { file_url } = await withRateLimitRetry(
      () => base44.asServiceRole.integrations.Core.UploadFile({ file }),
      'File upload'
    );

    file = null;

    let uploadedBy = 'watcher-agent';
    const creatorMatch = String(fileName).match(/^\d{3}([YAEZ])/i);
    if (creatorMatch) {
      const char = creatorMatch[1].toUpperCase();
      if (char === 'Y') uploadedBy = 'yagiz@tsy.com.tr';
      else if (char === 'A') uploadedBy = 'ahmet@tsy.com.tr';
      else if (char === 'E') uploadedBy = 'erkan@tsy.com.tr';
      else if (char === 'Z') uploadedBy = 'azra@tsy.com.tr';
    }

    return Response.json({
      success: true,
      uploaded: true,
      file_url,
      branch_id: branchId,
      branch_name: branch.name,
      file_name: upperFileName,
      folder_path: folderPath,
      uploaded_by: uploadedBy,
    });
  } catch (error) {
    console.error('pushPdfV10 error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});