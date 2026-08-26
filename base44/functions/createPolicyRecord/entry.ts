// createPolicyRecord: pushPdfV10'dan ayrılan follow-up invocation.
// Upload tamamlandıktan sonra watcher bu fonksiyonu çağırır → PolicyRecord.create yapar.
// pushPdfV10 lean olduğu için: working_mode kontrolü + duplicate check + folder path
// hesabı burada yapılır. Watcher zaten getExistingFileNames ile ön-filtreleme yapar,
// buradaki duplicate check sadece race-condition güvenliği.
// Retry: max 2 deneme, sabit 500ms. Fresh client (createClientFromRequest) kullanılır.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const MONTHS_TR = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

function extractMonthName(folderName) {
  if (!folderName) return null;
  const upper = folderName.toLocaleUpperCase('tr-TR');
  for (const m of MONTHS_TR) {
    if (upper.includes(m)) return m;
  }
  return null;
}

function computeShortFolderPath(folderPath, branchFolderPaths) {
  let shortFolderPath = folderPath;
  if (folderPath && branchFolderPaths && branchFolderPaths.length > 0) {
    for (const basePath of branchFolderPaths) {
      const normalizedBase = basePath.replace(/[/\\]+$/, '').replace(/\\/g, '/');
      const normalizedFolder = folderPath.replace(/\\/g, '/');
      if (normalizedFolder.startsWith(normalizedBase + '/') || normalizedFolder.startsWith(normalizedBase + '\\')) {
        const relative = normalizedFolder.slice(normalizedBase.length + 1);
        shortFolderPath = relative || folderPath.split(/[/\\]/).filter(Boolean).pop() || folderPath;
        break;
      }
      const baseParts = normalizedBase.split('/').filter(Boolean);
      const folderParts = normalizedFolder.split('/').filter(Boolean);
      const baseLastPart = baseParts[baseParts.length - 1]?.toLowerCase();
      const baseIdx = folderParts.findIndex((p) => p.toLowerCase() === baseLastPart);
      if (baseIdx >= 0 && baseIdx < folderParts.length - 1) {
        shortFolderPath = folderParts.slice(baseIdx + 1).join('/');
        break;
      }
    }
  }
  if (shortFolderPath.includes('\\') || shortFolderPath.includes('/')) {
    const parts = shortFolderPath.split(/[/\\]/).filter(Boolean);
    shortFolderPath = parts[parts.length - 1] || shortFolderPath;
  }
  const monthName = extractMonthName(shortFolderPath);
  if (monthName) shortFolderPath = monthName;
  return shortFolderPath;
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

  try {
    const body = await req.json();
    const { file_url, branch_id, branch_name, file_name, folder_path, uploaded_by, ocr_text } = body;

    if (!file_url || !branch_id || !file_name) {
      return Response.json({ error: 'Eksik parametreler: file_url, branch_id, file_name gerekli' }, { status: 400 });
    }

    const dummyReq = new Request(req.url, { headers: req.headers });
    const base44 = createClientFromRequest(dummyReq);

    // 1) working_mode kontrolü — manual modda kayıt oluşturma.
    try {
      const modeSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'working_mode' });
      const workingMode = modeSettings?.[0]?.value;
      if (workingMode === 'manual') {
        return Response.json({
          success: false,
          blocked: true,
          message: 'Sistem şu an "Sadece El ile Yükleme" modundadır. Otomatik kayıt devre dışı.',
        }, { status: 200 });
      }
    } catch (e) {
      console.warn('working_mode okunamadı, otomatik mod varsayılıyor:', e.message);
    }

    // 2) Duplicate check — race-condition güvenliği. Watcher ön-filtre yapar ama
    //    eşzamanlı upload'lar çakışabilir. Varsa folder_path güncelle, kayıt oluşturma.
    const matches = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name }, null, 10),
      'Duplicate check by file_name'
    );
    if (matches.length > 0) {
      const existing = matches[0];
      if (folder_path) {
        const currentFP = existing.folder_path || '';
        const isAlreadyMonth = MONTHS_TR.includes(currentFP.toLocaleUpperCase('tr-TR'));
        if (!isAlreadyMonth) {
          const branches = await base44.asServiceRole.entities.Branch.filter({ id: branch_id });
          const branch = branches[0];
          const shortFP = computeShortFolderPath(folder_path, branch?.folder_paths || []);
          await withRateLimitRetry(
            () => base44.asServiceRole.entities.PolicyRecord.update(existing.id, { folder_path: shortFP }),
            'Update folder_path'
          ).catch(() => {});
        }
      }
      return Response.json({ success: true, skipped: true, message: 'Dosya sistemde zaten mevcut, atlandı.' });
    }

    // 3) Folder path kısaltma — branch folder_paths'e göre relative yap.
    let shortFolderPath = folder_path || '';
    if (folder_path) {
      const branches = await base44.asServiceRole.entities.Branch.filter({ id: branch_id });
      const branch = branches[0];
      if (branch) {
        shortFolderPath = computeShortFolderPath(folder_path, branch.folder_paths || []);
      }
    }

    // 4) Create record. Watcher'dan OCR metni geldiyse extracted_data'ya göm
    // ki extractPdfData vision LLM'e düşmeden bu metni kullansın (kredi tasarrufu).
    const record = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.create({
        branch_id,
        branch_name: branch_name || '',
        file_name,
        folder_path: shortFolderPath,
        file_url,
        extraction_status: 'pending',
        uploaded_by: uploaded_by || 'watcher-agent',
        extracted_data: ocr_text ? { _ocr_text: ocr_text } : {},
      }),
      'Policy record create'
    );

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('createPolicyRecord error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});