// createPolicyRecord: pushPdfV10'dan ayrılan follow-up invocation.
// Upload tamamlandıktan sonra watcher bu fonksiyonu çağırır → PolicyRecord.create yapar.
// pushPdfV10 lean olduğu için: working_mode kontrolü + duplicate check + folder path
// hesabı burada yapılır. Watcher zaten getExistingFileNames ile ön-filtreleme yapar,
// buradaki duplicate check sadece race-condition güvenliği.
// Retry: max 2 deneme, sabit 500ms. Fresh client (createClientFromRequest) kullanılır.
// v2: extracted_data + şirket/tür eşleştirme → LLM'siz completed.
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

// Company/PolicyType listelerini 30 sn cache'le (her dosya için tekrar sorgulamayı önler)
let _companiesCache = null;
let _companiesCacheTime = 0;
let _policyTypesCache = null;
let _policyTypesCacheTime = 0;

async function getCompaniesCached(base44) {
  const now = Date.now();
  if (_companiesCache && (now - _companiesCacheTime) < 30000) return _companiesCache;
  _companiesCache = await base44.asServiceRole.entities.Company.list();
  _companiesCacheTime = now;
  return _companiesCache;
}

async function getPolicyTypesCached(base44) {
  const now = Date.now();
  if (_policyTypesCache && (now - _policyTypesCacheTime) < 30000) return _policyTypesCache;
  _policyTypesCache = await base44.asServiceRole.entities.PolicyType.list();
  _policyTypesCacheTime = now;
  return _policyTypesCache;
}

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { file_url, branch_id, branch_name, file_name, folder_path, uploaded_by, ocr_text, extracted_data } = body;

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

    // 4) Watcher'dan regex ile çıkarılmış alanlar varsa şirket/tür eşleştir.
    //    Tüm alanlar + şirket/tür bulunursa LLM çağrısına gerek kalmadan 'completed' yap.
    let companyId = null;
    let companyName = null;
    let policyTypeId = null;
    let policyTypeName = null;
    let finalStatus = 'pending';

    if (extracted_data && Object.keys(extracted_data).length > 0) {
      const fileNameUpper = file_name.toUpperCase();
      const companies = await getCompaniesCached(base44);
      for (const c of companies) {
        if (!c.name) continue;
        const cNameUpper = c.name.toUpperCase();
        const cFirstWord = cNameUpper.split(' ')[0];
        if (fileNameUpper.includes(cNameUpper) || (cFirstWord.length >= 3 && fileNameUpper.includes(cFirstWord))) {
          companyId = c.id;
          companyName = c.name;
          break;
        }
      }
      const policyTypes = await getPolicyTypesCached(base44);
      for (const pt of policyTypes) {
        if (!pt.name) continue;
        const ptNameUpper = pt.name.toUpperCase();
        if (fileNameUpper.includes(ptNameUpper)) {
          policyTypeId = pt.id;
          policyTypeName = pt.name;
          break;
        }
      }
      const hasCore = (extracted_data.police_no || extracted_data.dask_police_no) &&
        (extracted_data.adi_soyadi || extracted_data.sigortali_adi) &&
        extracted_data.tanzim_tarihi &&
        (extracted_data.brüt_prim ?? extracted_data.prim) != null &&
        extracted_data.description &&
        extracted_data.police_zeyil_adi &&
        extracted_data.para_birimi;
      if (hasCore && companyId && policyTypeId) {
        finalStatus = 'completed';
        console.log(`[REGEX-SKIP] ${file_name} → completed (LLM çağrılmadı)`);
      }
    }

    // 5) Create record
    const record = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.create({
        branch_id,
        branch_name: branch_name || '',
        file_name,
        folder_path: shortFolderPath,
        file_url,
        extraction_status: finalStatus,
        uploaded_by: uploaded_by || 'watcher-agent',
        // _ocr_text artık veritabanına yazılmıyor — alan boyut limitini aşıyor.
        // extractPdfData, _ocr_text yoksa PDF'ten metni kendisi çıkarır (fallback).
        // Gelen veriden ham PDF/OCR metnini kesinlikle ayıkla — kayıt boyutunu şişirip
        // okuma kotasını tüketiyor. Metin gerekirse extractPdfData yeniden çıkarır.
        extracted_data: Object.fromEntries(
          Object.entries(extracted_data || {}).filter(([k]) => !k.startsWith('_ocr'))
        ),
        company_id: companyId,
        company_name: companyName,
        policy_type_id: policyTypeId,
        policy_type_name: policyTypeName,
      }),
      'Policy record create'
    );

    return Response.json({ success: true, record_id: record.id, status: finalStatus });
  } catch (error) {
    console.error('createPolicyRecord error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});