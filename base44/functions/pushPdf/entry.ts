import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const MONTHS_TR = ['OCAK','ŞUBAT','MART','NİSAN','MAYIS','HAZİRAN','TEMMUZ','AĞUSTOS','EYLÜL','EKİM','KASIM','ARALIK'];

// "03-PELİN MART 2026" → "MART", "PELİN 2026" → null
const extractMonthName = (folderName) => {
  if (!folderName) return null;
  const upper = folderName.toLocaleUpperCase('tr-TR');
  for (const m of MONTHS_TR) {
    if (upper.includes(m)) return m;
  }
  return null;
};

const normalizeFilename = (name) => {
  if (!name) return '';
  // getExistingFileNames ile uyumlu
  return name.trim().replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i').toLowerCase();
};

const toUpperCaseName = (name) => {
  if (!name) return '';
  return name.trim().toUpperCase();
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

    // GLOBAL duplikat kontrol — tüm şubelerde aynı dosya adını ara
    const checkDuplicate = async () => {
      const matches = await withRateLimitRetry(
        () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name: upperFileName }, null, 10),
        'Duplicate check by file_name'
      );
      if (matches.length > 0) return matches[0];
      // Case-insensitive fallback: şube bazlı tarama
      const branchRecords = await withRateLimitRetry(
        () => base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: branchId }, null, 5000),
        'Duplicate check branch records'
      );
      return branchRecords.find(r => {
        const recordNameNorm = normalizeFilename(r.file_name);
        const recordNameNormUpper = normalizeFilename(toUpperCaseName(r.file_name));
        return recordNameNorm === normalizedFileName || recordNameNormUpper === normalizeFilename(upperFileName);
      }) || null;
    };

    let duplicateRecord = await checkDuplicate();
    let isDuplicate = !!duplicateRecord;

    if (isDuplicate) {
      // Mevcut kayıtta folder_path boşsa veya tam yolsa güncelle
      if (folderPath && duplicateRecord) {
        const existingRecord = duplicateRecord;
        const currentFP = existingRecord?.folder_path || '';
        const isAlreadyMonth = MONTHS_TR.includes(currentFP.toLocaleUpperCase('tr-TR'));
        const needsUpdate = existingRecord && !isAlreadyMonth;
        if (needsUpdate) {
          // Kısa folder path hesapla
          let shortFP = folderPath;
          if (branch.folder_paths && branch.folder_paths.length > 0) {
            for (const basePath of branch.folder_paths) {
              const normalizedBase = basePath.replace(/[/\\]+$/, '').replace(/\\/g, '/');
              const normalizedFolder = folderPath.replace(/\\/g, '/');
              if (normalizedFolder.startsWith(normalizedBase + '/') || normalizedFolder.startsWith(normalizedBase + '\\')) {
                const relative = normalizedFolder.slice(normalizedBase.length + 1);
                shortFP = relative || folderPath.split(/[/\\]/).filter(Boolean).pop() || folderPath;
                break;
              }
              const baseParts = normalizedBase.split('/').filter(Boolean);
              const folderParts = normalizedFolder.split('/').filter(Boolean);
              const baseLastPart = baseParts[baseParts.length - 1]?.toLowerCase();
              const baseIdx = folderParts.findIndex(p => p.toLowerCase() === baseLastPart);
              if (baseIdx >= 0 && baseIdx < folderParts.length - 1) {
                shortFP = folderParts.slice(baseIdx + 1).join('/');
                break;
              }
            }
          }
          if (shortFP.includes('\\') || shortFP.includes('/')) {
            const parts = shortFP.split(/[/\\]/).filter(Boolean);
            shortFP = parts[parts.length - 1] || shortFP;
          }
          const monthFP = extractMonthName(shortFP);
          if (monthFP) shortFP = monthFP;
          await withRateLimitRetry(
            () => base44.asServiceRole.entities.PolicyRecord.update(existingRecord.id, { folder_path: shortFP }),
            'Update folder_path'
          ).catch(() => {});
        }
      }
      return Response.json({
        success: true,
        skipped: true,
        message: 'Dosya sistemde zaten mevcut, atlandı.',
      });
    }

    const { file_url } = await withRateLimitRetry(
      () => base44.asServiceRole.integrations.Core.UploadFile({ file }),
      'File upload'
    );

    // folder_path'ten branch ana klasör yolunu çıkar, sadece alt klasör adını sakla
    let shortFolderPath = folderPath;
    if (folderPath && branch.folder_paths && branch.folder_paths.length > 0) {
      for (const basePath of branch.folder_paths) {
        const normalizedBase = basePath.replace(/[/\\]+$/, '').replace(/\\/g, '/');
        const normalizedFolder = folderPath.replace(/\\/g, '/');
        if (normalizedFolder.startsWith(normalizedBase + '/') || normalizedFolder.startsWith(normalizedBase + '\\')) {
          const relative = normalizedFolder.slice(normalizedBase.length + 1);
          shortFolderPath = relative || folderPath.split(/[/\\]/).filter(Boolean).pop() || folderPath;
          break;
        }
        // Aynı son parçayla eşleşme (case insensitive)
        const baseParts = normalizedBase.split('/').filter(Boolean);
        const folderParts = normalizedFolder.split('/').filter(Boolean);
        const baseLastPart = baseParts[baseParts.length - 1]?.toLowerCase();
        // Branch ana klasörünü folder parçalarında bul
        const baseIdx = folderParts.findIndex(p => p.toLowerCase() === baseLastPart);
        if (baseIdx >= 0 && baseIdx < folderParts.length - 1) {
          shortFolderPath = folderParts.slice(baseIdx + 1).join('/');
          break;
        }
      }
    }
    // Eğer hâlâ tam yol gibiyse, son parçayı al
    if (shortFolderPath.includes('\\') || shortFolderPath.includes('/')) {
      const parts = shortFolderPath.split(/[/\\]/).filter(Boolean);
      shortFolderPath = parts[parts.length - 1] || shortFolderPath;
    }
    const monthName = extractMonthName(shortFolderPath);
    if (monthName) shortFolderPath = monthName;

    // Race condition koruması: yükleme öncesi son bir kez daha kontrol et
    const lastCheck = await checkDuplicate();
    if (lastCheck) {
      console.log(`[RACE-GUARD] ${upperFileName} zaten oluşturulmuş, atlanıyor.`);
      return Response.json({ success: true, skipped: true, message: 'Dosya sistemde zaten mevcut, atlandı.' });
    }

    // Dosya adının başındaki 3 haneli sayıdan sonra gelen harfe göre ekleyeni belirle (örn: 029Y -> Yağız)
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
        file_name: toUpperCaseName(fileName),
        folder_path: shortFolderPath,
        file_url,
        extraction_status: 'pending',
        uploaded_by: uploadedBy,
      }),
      'Policy record create'
    );

    // POST-CREATE GUARD: Eşzamanlı paralel istek başka bir kayıt oluşturduysa, en eski olanı tut, kendi yenimizi sil
    try {
      const allMatches = await withRateLimitRetry(
        () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name: upperFileName, branch_id: branchId }, '-created_date', 10),
        'Post-create duplicate scan'
      );
      const sameNameRecords = allMatches.filter(r => normalizeFilename(r.file_name) === normalizedFileName);
      if (sameNameRecords.length > 1) {
        // En eski kaydı bul ve onu tut
        const sorted = sameNameRecords.sort((a, b) => new Date(a.created_date) - new Date(b.created_date));
        const keeper = sorted[0];
        if (keeper.id !== record.id) {
          // Bizim kaydımız yeni — sil
          await base44.asServiceRole.entities.PolicyRecord.delete(record.id).catch(() => {});
          console.log(`[POST-GUARD] ${upperFileName} paralel kayıt tespit edildi, yeni kaydımız (${record.id}) silindi, keeper: ${keeper.id}`);
          return Response.json({ success: true, skipped: true, message: 'Paralel istek nedeniyle atlandı.', record_id: keeper.id });
        }
      }
    } catch (e) {
      console.warn('[POST-GUARD] hata:', e.message);
    }

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdf error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});