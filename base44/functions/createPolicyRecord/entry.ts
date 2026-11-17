// createPolicyRecord: pushPdfV10'dan ayrılan follow-up invocation.
// Upload tamamlandıktan sonra watcher bu fonksiyonu çağırır → PolicyRecord.create yapar.
// v3.2: Watcher'ın regex ile çıkardığı alanlar DOĞRULANIR. Şüpheli değer (satır sonu içeren
// isim, yarım plaka, 100 TL altı poliçe primi vb.) silinir ve kayıt 'pending' kalır →
// LLM sadece eksik alanları tamamlar. Şirket/tür eşleşmesi Türkçe-normalize + kısaltma
// tablosu (TRF→TRAFİK, AK→AKSİGORTA) ile yapılır → çoğu belge LLM'siz 'completed' olur.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const FN_VERSION = 'createPolicyRecord-v3.6';

const MONTHS_TR = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

// Dosya adı / şirket adı kısaltma eşlemeleri (Türkçe-normalize edilmiş ASCII büyük harf)
const TYPE_ALIASES = {
  TRF: 'TRAFIK', TRAFIK: 'TRAFIK', KASKO: 'KASKO', KSK: 'KASKO', DASK: 'DASK', KONUT: 'KONUT',
  ESYA: 'KONUT', MUHTEVIYAT: 'KONUT', YESILKART: 'YESILK', YESILK: 'YESILK',
  ISY: 'ISYERI', ISYERI: 'ISYERI', FK: 'FK', ZKFK: 'FK', IMM: 'IMM', HAYAT: 'HAYAT',
  NAKLIYAT: 'NAKLIYAT', NAKLIYE: 'NAKLIYAT', TARSIM: 'TARSIM', OSS: 'OSS',
  TSS: 'TSAGLIK', YSS: 'YSAGLIK', SEYAHAT: 'SSAGLIK', SYHT: 'SSAGLIK', SORUMLULUK: 'SORUMLULUK',
};
const VEHICLE_TYPES = ['TRAFIK', 'KASKO', 'IMM'];

const fold = (value) => String(value || '')
  .toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ç/g, 'C').replace(/Ğ/g, 'G')
  .replace(/Ö/g, 'O').replace(/Ş/g, 'S').replace(/Ü/g, 'U');

const tokensOf = (value) => fold(value).split(/[^A-Z0-9]+/).filter(Boolean);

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

const stripFold = (value) => fold(value).replace(/[^A-Z0-9]/g, '');

// Şirket: tam ad → tam token (sondan başa, uzun ad öncelikli) → benzersiz önek kısaltması (AK → AKSIGORTA).
function matchCompany(fileName, companies) {
  const fileFold = fold(fileName);
  const allTokens = tokensOf(fileName);
  const named = companies.filter((c) => c.name).slice()
    .sort((a, b) => fold(b.name).length - fold(a.name).length);
  const full = named.find((c) => {
    const cn = fold(c.name).replace(/\bA\.?\s*S\.?$/i, '').trim();
    return cn.length >= 4 && new RegExp(`(?<![A-Z0-9])${cn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Z0-9])`).test(fileFold);
  });
  if (full) return full;
  for (let i = allTokens.length - 1; i >= 0; i--) {
    const tok = allTokens[i];
    if (tok.length < 3) continue;
    const exact = named.find((c) => (fold(c.name).split(/[^A-Z0-9]+/)[0] || '') === tok);
    if (exact) return exact;
  }
  const shortTokens = allTokens.filter((t) => /^[A-Z]{2,}$/.test(t) && !TYPE_ALIASES[t]);
  for (let i = shortTokens.length - 1; i >= 0; i--) {
    const tok = shortTokens[i];
    const hits = named.filter((c) => {
      const first = fold(c.name).split(/[^A-Z0-9]+/)[0] || '';
      return first.startsWith(tok);
    });
    if (hits.length === 1) return hits[0];
  }
  return null;
}

// Tür: dosya adı token'ları (sondan başa) kısaltma tablosuyla ve noktalama-arındırılmış adlarla eşleştirilir.
function matchPolicyType(fileName, description, policyTypes) {
  const byFold = new Map();
  const byStripped = new Map();
  for (const pt of policyTypes) {
    if (!pt.name) continue;
    if (!byFold.has(fold(pt.name))) byFold.set(fold(pt.name), pt);
    const s = stripFold(pt.name);
    if (s.length >= 3 && !byStripped.has(s)) byStripped.set(s, pt);
  }
  if (/FERDI\s+KAZA/.test(fold(fileName)) && byStripped.has('FK')) return byStripped.get('FK');
  if (/YESIL\s+KART/.test(fold(fileName)) && byStripped.has('YESILK')) return byStripped.get('YESILK');
  const fileToks = tokensOf(fileName);
  for (let i = fileToks.length - 1; i >= 0; i--) {
    const tok = fileToks[i];
    const alias = TYPE_ALIASES[tok];
    if (alias) {
      const found = byFold.get(alias) || byStripped.get(stripFold(alias));
      if (found) return found;
    }
    if (tok.length >= 4 && (byFold.has(tok) || byStripped.has(tok))) {
      return byFold.get(tok) || byStripped.get(tok);
    }
  }
  const descStripped = stripFold(description);
  if (descStripped) {
    const found = [...byStripped.entries()].filter(([name]) => name.length >= 4 && descStripped.includes(name));
    if (found.length === 1) return found[0][1];
  }
  return null;
}

const isEmpty = (v) => v == null || v === '' || String(v).toLowerCase() === 'null';

// Regex çıktısını doğrula; şüpheli alanları sil. Dönen: { data, reasons[] }
function sanitizeExtracted(raw, policyTypeName) {
  const data = Object.fromEntries(Object.entries(raw || {}).filter(([k]) => !k.startsWith('_ocr')));
  const reasons = [];

  if (typeof data.adi_soyadi === 'string') {
    const name = data.adi_soyadi.trim();
    if (/\n/.test(name) || /\d/.test(name) || name.split(/\s+/).length < 2) {
      delete data.adi_soyadi;
      reasons.push('adi_soyadi');
    } else {
      data.adi_soyadi = name;
    }
  }

  if (!isEmpty(data.plaka)) {
    const plate = String(data.plaka).replace(/\s+/g, '').toUpperCase();
    if (/^\d{2}[A-Z]{1,3}\d{2,5}$/.test(plate)) data.plaka = plate;
    else { delete data.plaka; reasons.push('plaka'); }
  }

  const isZeyil = data.document_type === 'Zeyil' || data.police_zeyil_adi === 'Zeyil';
  if (data['brüt_prim'] != null) {
    const prim = Number(data['brüt_prim']);
    if (!Number.isFinite(prim) || (!isZeyil && prim < 100)) {
      delete data['brüt_prim'];
      reasons.push('brüt_prim');
    }
  }

  if (!isEmpty(data.police_no) && String(data.police_no).replace(/\D/g, '').length < 6) {
    delete data.police_no;
    reasons.push('police_no');
  }

  const typeFold = fold(policyTypeName);
  if (VEHICLE_TYPES.some((t) => typeFold.includes(t)) && isEmpty(data.plaka)) reasons.push('plaka_required');
  if (isZeyil && isEmpty(data.zeyil_no)) reasons.push('zeyil_no_required');

  return { data, reasons };
}

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const body = await req.json().catch(() => ({}));
  const incomingToken = req.headers.get('x-watcher-token') || body?.internal_secret;

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized', fn_version: FN_VERSION }, { status: 401 });
  }

  try {
    const { file_url, branch_id, branch_name, file_name, folder_path, uploaded_by, extracted_data } = body;

    if (!file_url || !branch_id || !file_name) {
      return Response.json({ error: 'Eksik parametreler: file_url, branch_id, file_name gerekli' }, { status: 400 });
    }

    const dummyReq = new Request(req.url, { headers: req.headers });
    const base44 = createClientFromRequest(dummyReq);

    // 1) working_mode kontrolü — manual modda kayıt oluşturma.
    try {
      const modeSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'working_mode' });
      if (modeSettings?.[0]?.value === 'manual') {
        return Response.json({
          success: false,
          blocked: true,
          message: 'Sistem şu an "Sadece El ile Yükleme" modundadır. Otomatik kayıt devre dışı.',
        }, { status: 200 });
      }
    } catch (e) {
      console.warn('working_mode okunamadı, otomatik mod varsayılıyor:', e.message);
    }

    // 2) Duplicate check — race-condition güvenliği.
    const matches = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name }, null, 10),
      'Duplicate check by file_name'
    );
    if (matches.length > 0) {
      // Dosya taşınmış / adı değişmiş olabilir: aynı isimli dosya için ikinci kayıt açma,
      // mevcut kaydın klasör bilgisini dosyanın güncel konumuna göre düzelt.
      const existing = matches[0];
      if (folder_path) {
        const branches = await base44.asServiceRole.entities.Branch.filter({ id: branch_id });
        const shortFP = computeShortFolderPath(folder_path, branches[0]?.folder_paths || []);
        if (shortFP && shortFP !== (existing.folder_path || '')) {
          await withRateLimitRetry(
            () => base44.asServiceRole.entities.PolicyRecord.update(existing.id, { folder_path: shortFP }),
            'Update folder_path'
          ).catch(() => {});
        }
      }
      return Response.json({ success: true, skipped: true, message: 'Dosya sistemde zaten mevcut, atlandı.', fn_version: FN_VERSION });
    }

    // 3) Folder path kısaltma
    let shortFolderPath = folder_path || '';
    if (folder_path) {
      const branches = await base44.asServiceRole.entities.Branch.filter({ id: branch_id });
      if (branches[0]) shortFolderPath = computeShortFolderPath(folder_path, branches[0].folder_paths || []);
    }

    // 4) Şirket/tür eşleştirme + regex verisini doğrula
    let company = null;
    let policyType = null;
    let finalData = {};
    let finalStatus = 'pending';
    let reasons = [];

    const hasRegexData = extracted_data && Object.keys(extracted_data).length > 0;
    const [companies, policyTypes] = await Promise.all([getCompaniesCached(base44), getPolicyTypesCached(base44)]);
    company = matchCompany(file_name, companies);
    policyType = matchPolicyType(file_name, null, policyTypes);

    // Watcher'ın yerel tahminleri yanlış ön veri gösteriyordu; yalnızca OCR metni
    // saklanır, tüm alanlar sunucuda PDF'den doğru şekilde okunur.
    if (hasRegexData) {
      reasons = [];
      if (typeof extracted_data._ocr_text === 'string' && extracted_data._ocr_text.trim()) {
        finalData = { _ocr_text: extracted_data._ocr_text };
      }
      console.log(`[WATCHER-RAW] ${file_name} → pending (sunucu okuyacak)`);
    }
    if (false) {
      const sanitized = sanitizeExtracted(extracted_data, policyType?.name);
      finalData = sanitized.data;
      reasons = sanitized.reasons;

      const hasCore = (!isEmpty(finalData.police_no) || !isEmpty(finalData.dask_police_no)) &&
        !isEmpty(finalData.adi_soyadi) &&
        !isEmpty(finalData.tanzim_tarihi) &&
        finalData['brüt_prim'] != null &&
        !isEmpty(finalData.description) &&
        !isEmpty(finalData.police_zeyil_adi) &&
        !isEmpty(finalData.para_birimi);

      if (hasCore && company && policyType && reasons.length === 0) {
        // Yerel okuma ön veridir; PDF koordinatlarıyla sunucuda doğrulanmadan
        // tamamlandı sayılmaz. Kuyruk yalnızca regex kullanır, LLM çağırmaz.
        finalStatus = 'pending';
        console.log(`[REGEX-VERIFY] ${file_name} → pending (PDF doğrulaması)`);
      } else {
        console.log(`[REGEX-PENDING] ${file_name} → eksik/şüpheli: ${[...reasons, !company && 'company', !policyType && 'type', !hasCore && 'core'].filter(Boolean).join(',')}`);
      }
    }

    const isZeyil = finalData.document_type === 'Zeyil';
    const record = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.create({
        branch_id,
        branch_name: branch_name || '',
        file_name,
        folder_path: shortFolderPath,
        file_url,
        extraction_status: finalStatus,
        uploaded_by: uploaded_by || 'watcher-agent',
        extracted_data: finalData,
        company_id: company?.id || null,
        company_name: company?.name || null,
        policy_type_id: policyType?.id || null,
        policy_type_name: policyType?.name || null,
        ...(finalStatus === 'completed' ? {
          document_type: isZeyil ? 'Zeyil' : 'Poliçe',
          zeyil_type: isZeyil ? (finalData.zeyil_type || null) : null,
        } : {}),
      }),
      'Policy record create'
    );

    // Kayıt açılır açılmaz okuma yapılır. Watcher çağrısında platform kullanıcı oturumu
    // olmadığı için SDK'nın fonksiyon çağrısı yetkisiz dönüyor ve kayıtlar 5 dakikalık
    // kuyruğa kalıyordu. extractPdfData, x-watcher-token başlığını kabul ediyor:
    // kendi genel adresimize doğrudan HTTP isteği ile çağırıyoruz.
    // Başarısız olursa kayıt 'pending' kalır, zamanlanmış kuyruk devralır.
    const rawAppUrl = (req.headers.get('x-base44-app-url') || '').trim().replace(/\/+$/, '');
    const appBaseUrl = rawAppUrl.startsWith('https://')
      ? rawAppUrl
      : 'https://pdf-pulse-track.base44.app';
    const invokePayload = {
      record_id: record.id,
      file_url,
      use_llm: false,
      force_extract: true,
      internal_secret: secretToken,
    };
    const callExtract = async () => {
      const res = await fetch(`${appBaseUrl}/api/functions/extractPdfData`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-watcher-token': secretToken },
        body: JSON.stringify(invokePayload),
        signal: AbortSignal.timeout(45000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`extractPdfData HTTP ${res.status}: ${errText.slice(0, 120)}`);
      }
      return res.json();
    };
    let outStatus = finalStatus;
    try {
      await callExtract();
      outStatus = 'extracted';
    } catch (firstErr) {
      await wait(1500);
      await callExtract()
        .then(() => { outStatus = 'extracted'; })
        .catch(e => console.log(`[AUTO-EXTRACT] ${file_name} kuyruğa bırakıldı: ${e?.message || firstErr?.message}`));
    }

    return Response.json({ success: true, record_id: record.id, status: outStatus, reasons, fn_version: FN_VERSION });
  } catch (error) {
    console.error('createPolicyRecord error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});