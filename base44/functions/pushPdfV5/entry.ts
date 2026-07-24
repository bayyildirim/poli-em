// pushPdfV5: Watcher'dan gelen PDF'leri PolicyRecord olarak kaydeder.
// pushPdfV3 deploy slotu bozulduğu (deploy engine "error") için temiz bir slotta yeniden yazıldı.
// ÇALIŞAN REÇETE (getWatcherConfig ile birebir): SDK 0.8.25 + dummyReq.
// 0.8.40 bu slotta boot'ta çöküyordu (502 "failed to start"); doğrudan req ise private app'te
// SDK'yı app-user auth'a zorlayıp 403 "auth_required" üretiyordu. dummyReq app-user auth'ı
// devre dışı bırakıp asServiceRole'ü temiz çalıştırıyor.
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

function normalizeFilename(name) {
  if (!name) return '';
  return name.trim().replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i').toLowerCase();
}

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
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === 7) throw error;
      const delay = 2000 * (attempt + 1);
      console.warn(`${label} rate limit, retrying in ${delay}ms`);
      await wait(delay);
    }
  }
  throw lastError;
}

// folder_path'ten branch ana klasör yolunu çıkar, sadece alt klasör/ay adını sakla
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

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Token auth geçti — temiz bir istek kopyasıyla SDK client oluştur (getWatcherConfig pattern).
  // Orijinal req'i doğrudan vermek private app'te asServiceRole'ü 403 auth_required'a düşürüyor.
  const dummyReq = new Request(req.url, { headers: req.headers });
  const base44 = createClientFromRequest(dummyReq);

  try {
    // Sistem çalışma modu kontrolü — "manual" ise Watcher'dan gelen dosyaları reddet
    try {
      const modeSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'working_mode' });
      const workingMode = modeSettings?.[0]?.value;
      if (workingMode === 'manual') {
        return Response.json({
          success: false,
          blocked: true,
          message: 'Sistem şu an "Sadece El ile Yükleme" modundadır. Otomatik gönderim devre dışı.',
        }, { status: 200 });
      }
    } catch (e) {
      console.warn('working_mode okunamadı, otomatik mod varsayılıyor:', e.message);
    }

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

    const normalizedFileName = normalizeFilename(fileName);
    const upperFileName = toUpperCaseName(fileName);

    const branches = await withRateLimitRetry(
      () => base44.asServiceRole.entities.Branch.filter({ id: branchId }),
      'Branch lookup'
    );
    const branch = branches[0];
    if (!branch) {
      return Response.json({ error: 'Şube bulunamadı' }, { status: 404 });
    }

    // GLOBAL duplikat kontrol — indexed file_name sorgusu (hızlı).
    const checkDuplicate = async () => {
      const matches = await withRateLimitRetry(
        () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name: upperFileName }, null, 10),
        'Duplicate check by file_name'
      );
      return matches.length > 0 ? matches[0] : null;
    };

    const duplicateRecord = await checkDuplicate();
    if (duplicateRecord) {
      // Mevcut kayıtta folder_path tam yol/boşsa ay adına güncelle
      if (folderPath) {
        const currentFP = duplicateRecord.folder_path || '';
        const isAlreadyMonth = MONTHS_TR.includes(currentFP.toLocaleUpperCase('tr-TR'));
        if (!isAlreadyMonth) {
          const shortFP = computeShortFolderPath(folderPath, branch.folder_paths || []);
          await withRateLimitRetry(
            () => base44.asServiceRole.entities.PolicyRecord.update(duplicateRecord.id, { folder_path: shortFP }),
            'Update folder_path'
          ).catch(() => {});
        }
      }
      return Response.json({ success: true, skipped: true, message: 'Dosya sistemde zaten mevcut, atlandı.' });
    }

    const { file_url } = await withRateLimitRetry(
      () => base44.asServiceRole.integrations.Core.UploadFile({ file }),
      'File upload'
    );

    const shortFolderPath = computeShortFolderPath(folderPath, branch.folder_paths || []);

    // Race condition koruması: yükleme öncesi son bir kez daha kontrol et
    const lastCheck = await checkDuplicate();
    if (lastCheck) {
      console.log(`[RACE-GUARD] ${upperFileName} zaten oluşturulmuş, atlanıyor.`);
      return Response.json({ success: true, skipped: true, message: 'Dosya sistemde zaten mevcut, atlandı.' });
    }

    // Dosya adının başındaki 3 haneli sayıdan sonra gelen harfe göre ekleyeni belirle
    let uploadedBy = 'watcher-agent';
    const creatorMatch = String(fileName).match(/^\d{3}([YAEZ])/i);
    if (creatorMatch) {
      const char = creatorMatch[1].toUpperCase();
      if (char === 'Y') uploadedBy = 'yagiz@tsy.com.tr';
      else if (char === 'A') uploadedBy = 'ahmet@tsy.com.tr';
      else if (char === 'E') uploadedBy = 'erkan@tsy.com.tr';
      else if (char === 'Z') uploadedBy = 'azra@tsy.com.tr';
    }

    const record = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.create({
        branch_id: branchId,
        branch_name: branch.name,
        file_name: upperFileName,
        folder_path: shortFolderPath,
        file_url,
        extraction_status: 'pending',
        uploaded_by: uploadedBy,
      }),
      'Policy record create'
    );

    // POST-CREATE GUARD: paralel istek başka bir kayıt oluşturduysa en eskiyi tut, yenimizi sil
    try {
      const allMatches = await withRateLimitRetry(
        () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name: upperFileName, branch_id: branchId }, '-created_date', 10),
        'Post-create duplicate scan'
      );
      const sameNameRecords = allMatches.filter((r) => normalizeFilename(r.file_name) === normalizedFileName);
      if (sameNameRecords.length > 1) {
        const sorted = sameNameRecords.sort((a, b) => new Date(a.created_date).getTime() - new Date(b.created_date).getTime());
        const keeper = sorted[0];
        if (keeper.id !== record.id) {
          await base44.asServiceRole.entities.PolicyRecord.delete(record.id).catch(() => {});
          console.log(`[POST-GUARD] ${upperFileName} paralel kayıt, yenimiz (${record.id}) silindi, keeper: ${keeper.id}`);
          return Response.json({ success: true, skipped: true, message: 'Paralel istek nedeniyle atlandı.', record_id: keeper.id });
        }
      }
    } catch (e) {
      console.warn('[POST-GUARD] hata:', e.message);
    }

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdfV5 error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});