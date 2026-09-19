import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// --- YARDIMCI ARAÇLAR ---
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (err) => String(err?.message || '').toLowerCase().includes('rate limit') || err?.status === 429;

const withRateLimitRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try { return await operation(); } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) throw error;
      await wait(Math.min(30000, 3000 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
};

// --- PDF METİN ÇIKARIMI (KREDİ TASARRUFU) ---
// PDF'i vision modele göndermek sayfa başına binlerce görüntü token'ı harcıyor
// (~13 kredi/belge). Sigorta poliçeleri dijital üretildiği için metni makine
// okunabilir; metni burada çıkarıp prompt'a düz yazı olarak gömüyoruz (~1-2 kredi).
// Metin çıkmazsa (taranmış/fotokopi belge) otomatik olarak eski vision yöntemine döner.
const MIN_USABLE_TEXT_LENGTH = 800;
const MAX_TEXT_CHARS = 15000;

// Gerçek veri desenleri — bir sayfada bunlardan ne kadar çok varsa
// o sayfa "veri sayfası"dır. Standart şartlar sayfaları sadece düz yazı içerir,
// bu desenleri içermez → düşük skor → elenir.
const DATA_PATTERNS = [
  /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g,           // Tarih: 24.08.2026, 24-08-2026
  /\b\d{4}-\d{2}-\d{2}\b/g,                          // ISO tarih: 2026-08-24
  /\b\d{1,3}(?:\.\d{3})*,\d{2}\s*(?:TL|TRY|₺)?\b/g, // Tutar: 1.234,56 TL
  /\b\d{2}[A-Z]{1,3}\d{2,4}\b/g,                    // Plaka: 34ABC123
  /\b\d{10,}\b/g,                                    // Poliçe no (uzun rakam)
  /\b\d{1,2}[A-Z]{1,3}\s?\d{2,4}\b/g,               // Plaka boşluklu: 34 ABC 123
];

// Sayfayı gerçek veri deseni yoğunluğuna göre puanla.
// Standart şartlar sayfaları düz yazıdır → 0-1 puan.
// Veri sayfaları tablo/desen içerir → 3+ puan.
function scorePage(text) {
  let score = 0;
  for (const pat of DATA_PATTERNS) {
    const matches = String(text || '').match(pat);
    if (matches) score += matches.length;
  }
  return score;
}

async function extractPdfText(fileUrl) {
  try {
    const res = await fetch(fileUrl);
    if (!res.ok) return null;
    const buffer = new Uint8Array(await res.arrayBuffer());
    const { extractText, getDocumentProxy } = await import('npm:unpdf@0.12.1');
    const pdf = await getDocumentProxy(buffer);
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];

    // Her sayfayı veri deseni yoğunluğuna göre puanla
    const scored = pages.map((p, i) => ({ text: p || '', page: i + 1, score: scorePage(p) }));
    const SCORE_THRESHOLD = 3;
    const dataPages = scored.filter(s => s.score >= SCORE_THRESHOLD);

    let selected;
    if (dataPages.length > 0) {
      // Veri sayfalarını skora göre sırala (yüksek skor = daha çok veri)
      // ama sayfa sırasını koru ki poliçe akışı bozulmasın
      selected = dataPages.sort((a, b) => a.page - b.page);
    } else {
      // Hiç veri deseni yoksa (taranmış/özel format) ilk 3 sayfa fallback
      selected = scored.slice(0, 3);
    }

    const limited = selected.map(s => s.text).join('\n\n');
    const clean = String(limited || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    const skippedCount = pages.length - selected.length;
    console.log(`Sayfa filtreleme: ${pages.length} sayfa → ${selected.length} gönderildi (${skippedCount} elendi), ${clean.length} karakter`);
    if (clean.length < MIN_USABLE_TEXT_LENGTH) {
      console.log(`PDF metni yetersiz (${clean.length} karakter) — vision yöntemine dönülüyor`);
      return null;
    }
    return clean.slice(0, MAX_TEXT_CHARS);
  } catch (error) {
    console.log('PDF metin çıkarımı başarısız, vision yöntemine dönülüyor:', error?.message);
    return null;
  }
}

const normalizeText = (val = '') => String(val).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const isDefinitelyPolice = (normVal) => ['police', 'poliçe', 'yenileme', 'anapolice'].some(k => normVal.includes(k));

// LLM/PDF metni bazen Türkçe karakterleri HTML entity olarak veriyor
// (örn. "ARA&#199;LAR" → "ARAÇLAR"). Görüntülemede bozuk görünmemesi için çözülür.
const decodeHtmlEntities = (str) => String(str)
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  // Bazı poliçe PDF'lerinin font eşlemesi bozuk: Türkçe harfler, Türkçe alfabede
  // bulunmayan benzer Latin harflerine dönüşüyor (örn. MALĜ → MALİ, TRAFĜK → TRAFİK).
  // Türkçede olmayan bu harfler doğru Türkçe karşılığına çevrilir.
  .replace(/[ĜĠĢ]/g, 'İ').replace(/[ĝġģ]/g, 'ı')
  .replace(/[ŜŠŚȘ]/g, 'Ş').replace(/[ŝšśș]/g, 'ş')
  .replace(/[ĆČĈ]/g, 'Ç').replace(/[ćčĉ]/g, 'ç')
  .replace(/[Ǧ]/g, 'Ğ').replace(/[ǧ]/g, 'ğ')
  .replace(/[ŪŬŮ]/g, 'Ü').replace(/[ūŭů]/g, 'ü')
  .replace(/[ŌŎŐ]/g, 'Ö').replace(/[ōŏő]/g, 'ö');

const isEmptyVal = (v) => v === undefined || v === null || String(v).trim() === '' || String(v).trim().toUpperCase() === 'NULL';

// --- MODÜL-SEVİYESİ ÖNBELLEK (kredi/kota tasarrufu) ---
// Company ve PolicyType listeleri her extraction çağrısında tekrar tekrar çekiliyordu;
// 30 dakika TTL ile modül sıcken önbellekten okunur.
const CACHE_TTL_MS = 30 * 60 * 1000;
const _cache = { companies: null, policyTypes: null, companiesAt: 0, policyTypesAt: 0 };

async function getCompaniesCached(base44) {
  const now = Date.now();
  if (_cache.companies && (now - _cache.companiesAt) < CACHE_TTL_MS) return _cache.companies;
  const list = await base44.asServiceRole.entities.Company.list();
  _cache.companies = list;
  _cache.companiesAt = now;
  return list;
}

async function getPolicyTypesCached(base44) {
  const now = Date.now();
  if (_cache.policyTypes && (now - _cache.policyTypesAt) < CACHE_TTL_MS) return _cache.policyTypes;
  const list = await base44.asServiceRole.entities.PolicyType.list();
  _cache.policyTypes = list;
  _cache.policyTypesAt = now;
  return list;
}

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Belge "Poliçe" mi "Zeyil" mi?', is_required: true },
  { key: 'description', label: 'AÇIKLAMA', type: 'text', extraction_hint: 'Poliçe başlık/açıklaması', is_required: true },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Düzenleme tarihi (YYYY-MM-DD)', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Kapsam başlangıç tarihi (YYYY-MM-DD)', is_required: true },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalı ad-soyad. "ADI SOYADI/ÜNVANI" satırına bak. YILDIZLI/MASKELİ adlar (örn: İ*******N, A*****Y) GEÇERLİDİR — yıldızlarıyla AYNEN yaz, ASLA null yapma.', is_required: true },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Poliçe no (rakam+çizgi, sıfırları koru). DASK\'ta "Sigorta Şirketi Poliçe No" al, boşsa null ver.', is_required: true },
  { key: 'dask_police_no', label: 'DASK POLİÇE NO', type: 'text', extraction_hint: 'Sadece DASK (Zorunlu Deprem) poliçelerinde: "DASK Poliçe No" alanının değeri. Diğer poliçe türlerinde null.', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası (örn: 34ABC123). RİZİKO/ARAÇ satırına bak.', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt prim (negatif=İADE/İPTAL)', is_required: true },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'TRY, USD, EUR', is_required: true },
  { key: 'kur', label: 'DÖVİZ KURU', type: 'number', extraction_hint: 'Kuru (sayısal)', is_required: true },
  { key: 'zeyil_konusu', label: 'ZEYİL KONUSU', type: 'text', extraction_hint: 'Zeyil nedeni', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Ek Belge No / Zeyil No. Poliçe belgelerinde null (boş) olur. Sadece Zeyil belgelerinde >0 olur.', is_required: false }
];

// --- 1. ŞABLON EŞLEŞME KONTROLÜ KALDIRILDI - DOĞRUDAN LLM İLE ÇIKARIM ---

// --- 2. EKSİK ALANLARI ÇIKARMA (LLM) ---
async function extractMissingFields(base44, existingData, fields, fileUrl, aiPrompt, zeyilTypeGroups, companies = null, policyTypes = null, pdfText = null) {
  // Elle girilen alanları yeniden çıkarma — koru
  const manualFields = Array.isArray(existingData._manual_fields) ? existingData._manual_fields : [];
  const missingFields = fields.filter(f => {
    if (manualFields.includes(f.key)) return false;
    return existingData[f.key] === undefined || existingData[f.key] === null || existingData[f.key] === '';
  });
  const needsDetection = Array.isArray(companies) && Array.isArray(policyTypes);
  if (missingFields.length === 0 && !needsDetection) return { extracted_data: existingData };

  const fieldProps = {};
  missingFields.forEach(f => {
    fieldProps[f.key] = {
      type: (f.type === 'number' || f.type === 'currency') ? 'number' : 'string',
      description: f.extraction_hint || f.label
    };
  });

  const fieldList = missingFields.map(f => `- ${f.label}: ${f.extraction_hint}`).join('\n');

  // Gerekirse şirket & tür tespitini de aynı prompt'a ekle (ekstra LLM çağrısını önler)
  let detectionPromptPart = '';
  if (needsDetection) {
    const companiesList = companies.map(c => `[ID:${c.id}] ${c.name}`).join('\n');
    const seenTypeNames = new Set();
    const typesList = policyTypes.filter(pt => {
      if (seenTypeNames.has(pt.name)) return false;
      seenTypeNames.add(pt.name);
      return true;
    }).map(pt => `- ${pt.name}${pt.description ? ` (${pt.description})` : ''}${pt.main_category ? ` [ana kategori: ${pt.main_category}]` : ''}`).join('\n');
    detectionPromptPart = `\n\nŞİRKET VE TÜR TESPİTİ:\nŞirketler:\n${companiesList}\nTürler (KISALTMADIR, anlamca en uygunu seç):\n${typesList}\nÖrnek: TRAFİK→TRAFİK, KASKO→KASKO, FERDİ KAZA→FK, ZORUNLU DEPREM→DASK\n- detected_company_id: listeden eşleşen ID\n- detected_policy_type_name: listeden eşleşen tür adı (boş bırakma)`;
  }

  const prompt = `Türkçe sigorta poliçesi PDF'sinden bu alanları ÇIKAR:\n\n${fieldList}\n\nKURALLAR:\n- Tarih: YYYY-MM-DD. Para: rakam+nokta (1500.50). Plaka: BÜYÜK harf (34ABC123).\n- TÜRK SAYI FORMATI: nokta BİNLİK, virgül ONDALIK ayracıdır. "9.861,10" → 9861.10 | "14.940,25" → 14940.25 | "1.500" → 1500. Tutarı ASLA 1000'e bölme (9.861,10 için 9.86 YAZMA).\n- YILDIZLI/MASKELİ değerler (örn: İ*******N, 3******6) GEÇERLİDİR → yıldızlarıyla AYNEN ver, ASLA null yapma.\n- Etiket bazen değerden SONRA gelir: ": ENVER DUMAN : N*****R ADI SOYADI ADRES" → ADI SOYADI="ENVER DUMAN".\n- Ad alanına TCK/vergi/adres/telefon KATMA. Komşu alanları karıştırma.\n- Bulamazsan null. Boş→null. Türkçe karakterleri koru.\n- İPTAL/İADE/FESİH/TENZİL/DEVİR/PİRİMSİZ: prim pozitif yazsa bile NEGATİF çıkar. Prim=0 ise Pirimsiz.\n${detectionPromptPart}\n${aiPrompt ? '\nÖZEL TALİMAT: ' + aiPrompt : ''}\n\nDÖNDÜR: JSON${pdfText ? `\n\n--- POLİÇE METNİ ---\n${pdfText}\n--- SON ---` : ''}`;

  // Build comprehensive schema for all fields
  const schemaProps = {};
  missingFields.forEach(f => {
    if (f.type === 'currency' || f.type === 'number') {
      schemaProps[f.key] = { type: 'number', description: f.label };
    } else if (f.type === 'date') {
      schemaProps[f.key] = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: f.label };
    } else {
      schemaProps[f.key] = { type: 'string', description: f.label };
    }
  });

  if (needsDetection) {
    schemaProps.detected_company_id = { type: 'string', description: 'Eşleşen şirketin ID değeri' };
    schemaProps.detected_policy_type_name = { type: 'string', description: 'Eşleşen poliçe türünün tam adı' };
  }

  // Metin çıkarıldıysa PDF'i EKLEME — metin prompt içinde zaten var (kredi tasarrufu).
  // Metin yoksa (taranmış belge) eski davranış: PDF'i vision modele gönder.
  const llmPayload = {
    prompt,
    model: 'gemini_3_flash',
    response_json_schema: {
      type: 'object',
      properties: schemaProps,
      required: []
    }
  };
  if (!pdfText) llmPayload.file_urls = [fileUrl];

  const result = await base44.asServiceRole.integrations.Core.InvokeLLM(llmPayload);

  // Tespit sonuçlarını ayır ve extracted_data'dan çıkar
  const detectedCompanyId = result.detected_company_id || null;
  const detectedPolicyTypeName = result.detected_policy_type_name || null;
  delete result.detected_company_id;
  delete result.detected_policy_type_name;

  // Zeyil türü eşleştirme
  if (result.police_zeyil_adi) {
    const zeyilRaw = result.police_zeyil_adi;
    const zeyilNorm = normalizeText(zeyilRaw);
    if (isDefinitelyPolice(zeyilNorm)) {
      result.police_zeyil_adi = 'Poliçe';
    } else {
      for (const [mainType, data] of Object.entries(zeyilTypeGroups || {})) {
        if (normalizeText(mainType) === zeyilNorm) {
          result.police_zeyil_adi = mainType;
          break;
        }
        // data yapısı: { label: '...', canonical_names: { '...': [...] } } olabilir
        if (data && typeof data === 'object') {
          const canonicalNames = Array.isArray(data) ? data : (data.canonical_names || {});
          if (Array.isArray(canonicalNames)) {
            const matchedAlias = canonicalNames.find((alias) => normalizeText(alias) === zeyilNorm);
            if (matchedAlias) {
              result.police_zeyil_adi = mainType;
              break;
            }
          } else if (typeof canonicalNames === 'object') {
            const allAliases = Object.values(canonicalNames).flat().filter(Boolean);
            const matchedAlias = allAliases.find((alias) => normalizeText(String(alias)) === zeyilNorm);
            if (matchedAlias) {
              result.police_zeyil_adi = mainType;
              break;
            }
          }
        }
      }
    }
  }

  // LLM bazen boş alanlar için literal "null" string'i döndürüyor → tüm alanlarda gerçek boş değere çevir
  // Ayrıca Türkçe karakterler bazen HTML entity olarak geliyor (Ç → &#199;) → çöz.
  for (const key of Object.keys(result)) {
    const v = result[key];
    if (typeof v !== 'string') continue;
    if (v.trim().toLowerCase() === 'null') { result[key] = null; continue; }
    result[key] = decodeHtmlEntities(v);
  }

  return { extracted_data: { ...existingData, ...result }, detected_company_id: detectedCompanyId, detected_policy_type_name: detectedPolicyTypeName };
}

// --- GÜNÜN DÖVİZ KURU (kredisiz) ---
// frankfurter.app açık/ücretsiz API'den güncel kuru çeker (1 döviz = ? TRY).
// LLM kullanılmaz — kredi maliyeti yok.
async function fetchCurrentRate(currency) {
  const cur = String(currency || '').toUpperCase();
  if (!cur || ['TRY', 'TL', '₺', ''].includes(cur)) return null;
  try {
    const res = await fetch(`https://api.frankfurter.app/latest?from=TRY&to=${cur}`);
    if (!res.ok) return null;
    const json = await res.json();
    const r = json?.rates?.[cur];
    if (r > 0) return Math.round((1 / r) * 100) / 100;
  } catch (e) {
    console.log('Kur alınamadı:', e?.message);
  }
  return null;
}

// --- TUTAR AYRIŞTIRMA (TR/US formatı) ---
// "9.861,10" → 9861.10 | "9,861.10" → 9861.10 | "1.500" → 1500 | "15,46" → 15.46
function parseAmountSmart(raw) {
  let s = String(raw ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  const neg = s.startsWith('-');
  s = s.replace(/^-/, '').replace(/[^0-9.,]/g, '');
  if (!s) return null;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');
  } else if (hasComma) {
    const tail = s.slice(s.lastIndexOf(',') + 1);
    s = tail.length === 2 ? s.replace(/,/g, '_').replace(/_(?=[^_]*$)/, '.').replace(/_/g, '') : s.replace(/,/g, '');
  } else if (hasDot) {
    const tail = s.slice(s.lastIndexOf('.') + 1);
    s = tail.length === 2 ? s.slice(0, s.lastIndexOf('.')).replace(/\./g, '') + '.' + tail : s.replace(/\./g, '');
  }
  const v = parseFloat(s);
  if (isNaN(v)) return null;
  return neg ? -v : v;
}

// PDF metninden BRÜT PRİM tutarını bul (etiket değerden önce ya da sonra olabilir)
function findPrimInText(text) {
  const up = String(text || '').toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ş/g, 'S').replace(/Ç/g, 'C').replace(/Ğ/g, 'G');
  const amount = '(-?(?:\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?|\\d+[.,]\\d{2}|\\d{3,}))';
  const label = '(?:TOPLAM\\s*)?BRUT\\s*PRIM(?:I|\\s*TUTARI)?(?:\\s*\\((?:TL|TRY)\\))?';
  for (const pattern of [
    new RegExp('TOPLAM\\s*BRUT\\s*PRIM[^0-9\\-]{0,20}' + amount),
    new RegExp(label + '[^0-9\\-]{0,20}' + amount),
    new RegExp(amount + '[^0-9A-Z]{0,10}' + label),
    // Bazı şirketler (Aksigorta vb.) brüt primi "Ödenecek Prim" / "Toplam Prim" olarak yazar
    new RegExp('ODENECEK\\s*PRIM(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp('TOPLAM\\s*PRIM(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp('GENEL\\s*TOPLAM(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    // DASK zeyil: "Zeyil Poliçe Primi" (zeyile özel prim değişikliği) varsa ONU al.
    // "Poliçe Primi" toplam poliçe primidir — zeyilde yanıltıcıdır (adres güncelleme
    // zeyilinde Poliçe Primi 2.106,38 ama Zeyil Poliçe Primi 0,00 = Pirimsiz).
    new RegExp('ZEYIL\\s*POLICE\\s*PRIMI(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    // DASK/Anadolu vb. primi "POLİÇE PRİMİ (TL)" olarak yazar (zeyil primi yoksa)
    new RegExp('(?<!ZEYIL\\s+)POLICE\\s*PRIMI(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    // Katılım (tekafül) şirketleri primi "BRÜT KATKI PRİMİ" olarak yazar
    new RegExp('BRUT\\s*KATKI\\s*PRIMI(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp(amount + '[^0-9A-Z]{0,10}BRUT\\s*KATKI\\s*PRIMI'),
  ]) {
    const m = up.match(pattern);
    if (m) {
      const v = parseAmountSmart(m[1]);
      if (v != null) return v;
    }
  }
  return null;
}

// --- 3. ŞİRKET VE TÜR TESPİTİ (LLM) ---
async function detectCompanyAndType(base44, fileUrl, companies, policyTypes) {
  const companiesList = companies.map(c => `[ID:${c.id}] ${c.name}`).join('\n');
  const typesList = [...new Set(policyTypes.map(pt => pt.name))].join('\n');

  const prompt = `PDF içeriğinden şirketi ve poliçe türünü tespit et.\n\nŞirketler:\n${companiesList}\n\nPoliçe Türleri:\n${typesList}`;

  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    file_urls: [fileUrl],
    model: 'gemini_3_flash',
    response_json_schema: {
      type: 'object',
      properties: {
        company_id: { type: 'string' },
        policy_type_name: { type: 'string' },
        document_title: { type: 'string' }
      }
    }
  });

  const company = companies.find(c => c.id === result.company_id) || null;
  const policyType = policyTypes.find(pt => normalizeText(pt.name) === normalizeText(result.policy_type_name)) || null;

  return { company, policyType, document_title: result.document_title };
}

// --- 4. ZEYİL TÜRÜNÜ BELİRLEME ---
function determineZeyilType(extractedData, zeyilTypeGroups = {}) {
  const zeyilRaw = extractedData.police_zeyil_adi || '';
  const zeyilNorm = normalizeText(zeyilRaw);
  const isPolice = isDefinitelyPolice(zeyilNorm);
  
  const document_type = isPolice ? 'Poliçe' : (zeyilRaw ? 'Zeyil' : null);
  let zeyil_type = null;

  if (document_type === 'Zeyil') {
    // Önce zeyilTypeGroups'ta eşleştir
    let mappedType = null;
    for (const [mainType, data] of Object.entries(zeyilTypeGroups || {})) {
      if (normalizeText(mainType) === zeyilNorm) {
        mappedType = mainType;
        break;
      }
      // data yapısı: { label: '...', canonical_names: { '...': [...] } } veya direkt array olabilir
      if (data && typeof data === 'object') {
        const canonicalNames = Array.isArray(data) ? data : (data.canonical_names || {});
        if (Array.isArray(canonicalNames)) {
          const matchedAlias = canonicalNames.find((alias) => normalizeText(alias) === zeyilNorm);
          if (matchedAlias) {
            mappedType = mainType;
            break;
          }
        } else if (typeof canonicalNames === 'object') {
          const allAliases = Object.values(canonicalNames).flat().filter(Boolean);
          const matchedAlias = allAliases.find((alias) => normalizeText(String(alias)) === zeyilNorm);
          if (matchedAlias) {
            mappedType = mainType;
            break;
          }
        }
      }
    }
    
    // Prim değerine göre plus/minus/zero - geniş alan listesi
    const primFieldKeys = [
      'brüt_prim', 'brut_prim', 'prim', 'prim_tutarı', 'prim_tutari',
      'net_prim', 'zeyil_prim', 'zeyil_poliçe_primi', 'zeyil_police_primi', 'toplam_prim'
    ];
    let totalPrimVal = null;
    for (const k of primFieldKeys) {
      const v = extractedData[k];
      if (v != null && v !== '' && v !== 'NULL') {
        const parsed = parseFloat(String(v).replace(/,/g, '.').replace(/[^0-9.\-]/g, ''));
        if (!isNaN(parsed)) { totalPrimVal = parsed; break; }
      }
    }
    // Prim bulunamadıysa metin içi sıfır prim desenlerine bak
    if (totalPrimVal === null) {
      const ft = [extractedData.police_zeyil_adi, extractedData.zeyil_konusu, extractedData.description]
        .filter(Boolean).join(' ').toLocaleLowerCase('tr-TR');
      if (/pirimsiz|prim yok|bedel değişiklik|bedel degisiklik|sadece bilgi/.test(ft)) totalPrimVal = 0;
    }
    const totalPrim = totalPrimVal ?? 0;
    zeyil_type = totalPrim === 0 ? 'zero' : totalPrim < 0 ? 'minus' : 'plus';
  }

  return { document_type, zeyil_type };
}

// --- KREDİSİZ (REGEX) ÇIKARIM ---
// LLM çağrılmadan PDF metninden + dosya adından alanları çıkarır.
const foldTr = (s) => String(s || '').toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U');

const TYPE_ALIASES = {
  TRF: 'TRAFIK', TRAFIK: 'TRAFIK', KASKO: 'KASKO', KSK: 'KASKO', DASK: 'DASK', KONUT: 'KONUT',
  ISY: 'ISYERI', ISYERI: 'ISYERI', FK: 'FK', FERDI: 'FK', IMM: 'IMM', HAYAT: 'HAYAT',
  NAKLIYAT: 'NAKLIYAT', TARSIM: 'TARSIM', OSS: 'OSS', SORUMLULUK: 'SORUMLULUK', SEYAHAT: 'SEYAHAT',
};

function matchCompanyByName(fileName, companies) {
  const f = foldTr(fileName);
  const named = (companies || []).filter(c => c.name);
  const full = named.find(c => f.includes(foldTr(c.name)));
  if (full) return full;
  for (const c of named) {
    const first = foldTr(c.name).split(/[^A-Z0-9]+/)[0] || '';
    if (first.length >= 3 && f.includes(first)) return c;
  }
  const tokens = f.split(/[^A-Z0-9]+/).filter(t => /^[A-Z]{2,}$/.test(t) && !TYPE_ALIASES[t]);
  for (const tok of tokens) {
    const hits = named.filter(c => (foldTr(c.name).split(/[^A-Z0-9]+/)[0] || '').startsWith(tok));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

// PDF metninden şirket tespiti (dosya adında şirket yoksa).
// 1) "Sigorta Şirketi Ünvanı / Sigortacı : X" etiketinin değeri
// 2) Metnin başında şirketin tam adı ya da ilk kelimesi + yakınında SİGORTA/KATILIM/HAYAT
//    (örn. "NEOVA KATILIM SİGORTA A.Ş."). En erken geçen şirket seçilir; böylece
//    adres/serbest metindeki "TÜRKİYE", "ANKARA" gibi kelimeler yanlış eşleşmez.
function matchCompanyInText(text, companies) {
  const up = foldTr(text).slice(0, 6000);
  const label = up.match(/SIGORTA(?:CI(?:NIN)?|\s*SIRKETI(?:NIN)?)\s*(?:UNVANI|UNVAN|ADI)?\s*:?\s*([^\n]{3,80})/);
  if (label) {
    const byLabel = matchCompanyByName(label[1], companies);
    if (byLabel) return byLabel;
  }
  let best = null;
  for (const c of companies || []) {
    if (!c.name) continue;
    const full = foldTr(c.name).replace(/\s+/g, ' ').trim();
    const tok = full.split(/[^A-Z0-9]+/)[0] || '';
    if (tok.length < 3) continue;
    let pos = up.indexOf(full);
    if (pos < 0) {
      const m = up.match(new RegExp(`\\b${tok}\\b[^\\n]{0,30}?\\b(?:SIGORTA|KATILIM|HAYAT|EMEKLILIK)\\b`));
      if (m) pos = m.index;
    }
    if (pos >= 0 && (best === null || pos < best.pos)) best = { pos, company: c };
  }
  return best?.company || null;
}

function matchTypeByName(fileName, description, policyTypes) {
  const byFold = new Map();
  for (const pt of policyTypes || []) {
    if (pt.name && !byFold.has(foldTr(pt.name))) byFold.set(foldTr(pt.name), pt);
  }
  for (const tok of foldTr(fileName).split(/[^A-Z0-9]+/).filter(Boolean)) {
    const alias = TYPE_ALIASES[tok];
    if (alias && byFold.has(alias)) return byFold.get(alias);
    if (tok.length >= 4 && byFold.has(tok)) return byFold.get(tok);
  }
  const d = foldTr(description);
  if (d) {
    const hits = [...byFold.entries()].filter(([n]) => n.length >= 4 && d.includes(n));
    if (hits.length === 1) return hits[0][1];
  }
  return null;
}

const toIsoDate = (raw) => {
  const m = String(raw || '').match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const iso = String(raw || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
};

const grab = (text, patterns) => {
  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1] && String(m[1]).trim()) return String(m[1]).trim();
  }
  return null;
};

// Sigortalı adı: PDF metni etiket desenleri → olmazsa dosya adından (metinde doğrulanan) ad
function regexInsuredName(text, fileName, companies, policyTypes) {
  const BAD = /(B[İI]LG[İI]LER|ADRES|TCK|VERG[İI]|UNVAN|ÜNVAN|S[İI]GORTA|POL[İI]Ç|TESL[İI]M|K[İI]ML[İI]K|DOĞUM|TARAF)/i;
  const clean = (v) => {
    if (!v) return null;
    const n = String(v).trim().replace(/\s{2,}/g, ' ');
    if (n.length < 5 || n.length > 60 || /\d/.test(n) || BAD.test(n) || !/\s/.test(n)) return null;
    // Adlar poliçelerde BÜYÜK harfle yazılır; küçük harfli cümleler ad değildir
    if (/[a-zçğıöşü]/.test(n) || /[.,;]/.test(n) || n.split(/\s+/).length > 4) return null;
    return n;
  };
  const stop = new Set([
    ...(companies || []).flatMap(c => foldTr(c.name).split(/[^A-Z0-9]+/)),
    ...(policyTypes || []).flatMap(t => foldTr(t.name).split(/[^A-Z0-9]+/)),
    ...Object.keys(TYPE_ALIASES),
    'PDF', 'ZEYL', 'ZEYIL', 'ZEYILI', 'IPTAL', 'IADE', 'PLAKA', 'YENILEME', 'POLICE', 'SIGORTA',
    'SIGORTASI', 'ADRES', 'DEGISIKLIGI', 'BLOK', 'DAIRE', 'KAT', 'NO', 'TSS', 'OTO', 'ARAC',
    'DEPREM', 'ZORUNLU', 'MAKBUZ', 'TEMDIT', 'DEVIR', 'FESIH', 'TENZIL', 'EK', 'KAZA', 'TAMAMLAYICI',
  ].filter(w => w && w.length > 1));

  const words = String(fileName || '').replace(/\.pdf$/i, '')
    .split(/[^A-Za-zÇĞİıÖŞÜçğöşü]+/)
    .filter(w => w.length > 1 && !stop.has(foldTr(w)));
  const tf = foldTr(text);
  if (words.length >= 2) {
    for (let len = Math.min(3, words.length); len >= 2; len--) {
      const cand = words.slice(0, len).join(' ');
      if (tf.includes(foldTr(cand))) return cand.toLocaleUpperCase('tr-TR');
    }
  }
  const byLabel = clean(grab(text, [
    /Ad\s*\/\s*Soyad\s*[:\n]\s*:?\s*([^\n:]+)/i,
    /Ad[ıi]\s*Soyad[ıi]\s*(?:\/\s*[ÜU]nvan[ıi])?\s*[:\n]\s*:?\s*([^\n:]+)/i,
    /Sigortal[ıi]\s*(?:Ad[ıi])?\s*[:\n]\s*:?\s*([^\n:]+)/i,
  ]));
  if (byLabel) return byLabel;
  return words.length >= 2 ? words.slice(0, 2).join(' ').toLocaleUpperCase('tr-TR') : null;
}

// Kullanıcı tanımlı (kredisiz) kalıpları uygula — dahili regexlerden ÖNCE çalışır
function applyCustomPatterns(text, patterns, companyId, policyTypeName) {
  const out = {};
  if (!text || !Array.isArray(patterns)) return out;
  const relevant = patterns
    .filter(p => p.is_active !== false && p.pattern && p.field_key)
    .filter(p => !p.company_id || p.company_id === companyId)
    .filter(p => !p.policy_type_name || normalizeText(p.policy_type_name) === normalizeText(policyTypeName || ''))
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  for (const p of relevant) {
    if (!isEmptyVal(out[p.field_key])) continue;
    try {
      const m = text.match(new RegExp(p.pattern, p.flags || 'i'));
      const raw = m?.[p.group ?? 1];
      if (isEmptyVal(raw)) continue;
      if (p.value_type === 'date') {
        const iso = toIsoDate(raw);
        if (iso) out[p.field_key] = iso;
      } else if (p.value_type === 'currency' || p.value_type === 'number') {
        const v = parseAmountSmart(raw);
        if (v != null) out[p.field_key] = v;
      } else {
        out[p.field_key] = decodeHtmlEntities(String(raw).trim().replace(/\s{2,}/g, ' '));
      }
    } catch (e) {
      console.log(`[PATTERN HATASI] ${p.field_key}: ${e?.message}`);
    }
  }
  return out;
}

// TABLO DÜZENİ: Bazı şirketler (Koru, Aksigorta vb.) etiketleri tek satırda,
// değerleri bir alt satırda verir:
//   "Poliçe No Yenileme No Zeyil No Branş Tanzim Tarihi Başlangıç Tarihi Bitiş Tarihi Süre
//    347212036 - - 344 16.09.2026 20.09.2026 20.09.2027 365"
// Etiketlerin sırasını okuyup, başlıktan sonra gelen tarihleri aynı sırayla eşler.
// NOT: Türkçe büyük harfler (İ, Ş, I) JS'in /i bayrağıyla eşleşmez; bu yüzden
// bu iki yardımcı, foldTr ile ASCII'ye katlanmış BÜYÜK harfli metin (up) üzerinde çalışır.
const DATE_RE = /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/g;
const DATE_LABELS = ['TANZIM', 'DUZENLEME', 'BASLANGIC', 'BASLAMA', 'BITIS'];
function applyDateLabels(labels, dates) {
  const out = {};
  let bitis = null;
  labels.forEach((l, i) => {
    const iso = toIsoDate(dates[i]);
    if (!iso) return;
    if (l === 'TANZIM' || l === 'DUZENLEME') out.tanzim_tarihi = iso;
    else if (l === 'BASLANGIC' || l === 'BASLAMA') out.baslangic_tarihi = iso;
    else if (l === 'BITIS') bitis = iso;
  });
  if (out.tanzim_tarihi && bitis && out.tanzim_tarihi > bitis) {
    out.tanzim_tarihi = bitis;
  }
  return out;
}
function parseHeaderRowDates(up) {
  const out = {};
  // Düzen 1: ardışık TARIHI etiketleri (Koru, Aksigorta vb.)
  const header = up.match(/((?:(?:TANZIM|DUZENLEME|BASLANGIC|BASLAMA|BITIS)\s*TARIHI\s*){2,3})/);
  if (header) {
    const labels = [...header[1].matchAll(/(TANZIM|DUZENLEME|BASLANGIC|BASLAMA|BITIS)/g)].map(m => m[1]);
    const after = up.slice(header.index + header[0].length, header.index + header[0].length + 250);
    const dates = after.match(DATE_RE) || [];
    if (dates.length >= labels.length) {
      Object.assign(out, applyDateLabels(labels, dates));
      if (Object.keys(out).length > 0) return out;
    }
  }
  // Düzen 2 (SOMPO): tarih etiketleri arasına "EK NO", "MÜŞTERİ NO" gibi
  // TARIHI olmayan etiketler karışmış. Tarih etiketlerini sırayla bul,
  // son etiketin ardından gelen değer satırındaki tarihleri aynı sırayla eşle.
  const labelRe = new RegExp(`((?:${DATE_LABELS.join('|')})\\s*TARIHI)`, 'g');
  const found = [...up.matchAll(labelRe)].map(m => ({
    label: m[1].match(new RegExp(DATE_LABELS.join('|')))[0],
    end: m.index + m[1].length,
  }));
  if (found.length >= 2) {
    const after = up.slice(found[found.length - 1].end, found[found.length - 1].end + 300);
    const dates = after.match(DATE_RE) || [];
    if (dates.length >= found.length) {
      Object.assign(out, applyDateLabels(found.map(f => f.label), dates));
    }
  }
  return out;
}

// TERS DÜZEN: Bazı şirketler (Neova vb.) değeri etiketten ÖNCE yazar:
//   "Tanzim TarihiBitiş Tarihi 12/09/2027 14/09/2026"
// İki tarih arasından tanzim daima daha erken olandır.
function parseReversedTanzim(up) {
  const m = up.match(/TANZIM\s*TARIHI\s*BITIS\s*TARIHI\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/);
  if (!m) return null;
  const a = toIsoDate(m[1]);
  const b = toIsoDate(m[2]);
  if (!a || !b) return null;
  return a < b ? a : b;
}

// Poliçe no: etiketten sonra (tablo düzeninde 200 karaktere kadar) harf önekli
// numaraları da yakalar (örn. "T-470592473-0-0"). En az 6 ardışık rakam şartı
// acente no (16152) ve tarihleri (16.09.2026) eler.
function parseHeaderRowPoliceNo(up) {
  const m = up.match(/POLICE\s*(?:NO|NUMARASI)([\s\S]{0,200})/);
  if (!m) return null;
  const tok = m[1].match(/(?:^|\s)([A-Z]{0,2}-?\d{6,}(?:[-\/]\d+)*)(?=\s|$)/);
  return tok ? tok[1] : null;
}

// HEPİYİ TABLO DÜZENİ: Etiketler tek satırda birleşik, değerler ya etiketlerden
// SONRA ya da ÖNCE gelir. İki düzeni de destekle:
//   Düzen 1 (etiket önce): "GünBitiş...Müşteri No. 365 18/09/2027 18/09/2026 18/09/2026 0301000326525700401378124826923"
//   Düzen 2 (değer önce): "60 16/11/2026 17/09/2026 17/09/2026 030100032621463240137870103365 GünBitiş...Müşteri No"
// Rakam bloğu: zeyil no (1 hane) + poliçe no (15 hane) + acente no (6) + müşteri no (8-9)
function parseReversedInfoRow(up) {
  const labelSeq = 'GUN\\s*BITIS\\s*TARIHI\\s*BASLAMA\\s*TARIHI\\s*TANZIM\\s*TARIHI\\s*ZEYIL\\s*NO\\s*POLICE\\s*NO\\s*ACENTE\\s*NO\\s*MUSTERI\\s*NO';
  // Düzen 1: etiketler önce, değerler sonra
  const m1 = up.match(new RegExp(labelSeq + '\\.?\\s*(\\d{1,3})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{20,})'));
  // Düzen 2: değerler önce, etiketler sonra
  const m2 = up.match(new RegExp('(\\d{1,3})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{20,})\\s*' + labelSeq));
  const m = m1 || m2;
  if (!m) return {};
  const out = {
    baslangic_tarihi: toIsoDate(m[3]),
    tanzim_tarihi: toIsoDate(m[4]),
  };
  const blob = m[5];
  // Müşteri no 8-9 hane olabilir; poliçe no 15 hane hedeflenir.
  // trailing = acente(6) + müşteri(8-9) = 14-15. 15 dene, poliçe 15 değilse 14 dene.
  let best = null;
  for (const trailing of [15, 14, 16, 13]) {
    if (blob.length <= trailing) continue;
    const core = blob.slice(0, blob.length - trailing);
    if (core.length < 2) continue;
    const zeyilDigit = parseInt(core[0], 10);
    const police = core.slice(1).replace(/^0+/, '') || '0';
    if (police.length < 10) continue;
    if (!best || police.length === 15) { best = { police, zeyilDigit }; if (police.length === 15) break; }
  }
  if (best && best.police.length >= 10) {
    out.police_no = best.police;
    out.zeyil_no = best.zeyilDigit;
  }
  return out;
}

function regexExtractFields(text, fileName, companies, policyTypes) {
  const out = {};
  if (!text) return out;
  const up = foldTr(text);
  const reversedRow = parseReversedInfoRow(up);

  // "Önceki/Eski Poliçe No" (bir önceki dönemin numarası) yakalanmasın
  // DASK belgelerinde "DASK Poliçe No" ayrı bir alandır; şirket poliçe no ile karışmasın
  const textNoPrev = text
    .replace(/DASK\s+Poli[çc]e\s*(?:No|Numaras[ıi])/gi, 'DASK_NO')
    .replace(/(?:Önceki|Onceki|ONCEKI|ÖNCEKİ|Eski|ESKİ|ESKI)\s+Poli[çc]e\s*(?:No|Numaras[ıi])/gi, 'ONCEKI_NO');
  const upNoPrev = up
    .replace(/DASK\s+POLICE\s*(?:NO|NUMARASI)/g, 'DASK_NO')
    .replace(/(?:ONCEKI|ESKI)\s+POLICE\s*(?:NO|NUMARASI)/g, 'ONCEKI_NO');
  const policeNo = grab(textNoPrev, [
    // DASK: şirketin kendi poliçe numarası (örn. 1479796426/00/00)
    /Sigorta\s*[ŞS]irketi\s*Poli[çc]e\s*No[^0-9]{0,20}([\d/\-]{6,})/i,
  ]) || grab(textNoPrev, [
    /Poli[çc]e\s*(?:No|Numaras[ıi])[^0-9]{0,20}(\d[\d/\-]{5,})/i,
    /(?:Yenileme|Ürün)\s*No[^0-9]{0,20}(\d[\d/\-]{5,})/i,
  ]) || parseHeaderRowPoliceNo(upNoPrev)
    // Ters düzen: "541937775Poliçe No"
    || (textNoPrev.match(/(\d{6,})\s*Poli[çc]e\s*No/) || [])[1]
    // Quick vb. değeri etiketten çok önce yazar; başlık bölgesindeki uzun (13+ hane)
    // tek numara poliçe numarasıdır (tarih/tutar bu uzunlukta olmaz)
    || (upNoPrev.slice(0, 4000).match(/(?:^|[\s:])(\d{13,})(?=\s|:|$)/) || [])[1];
  if (policeNo) out.police_no = policeNo;
  const dask = grab(text, [/DASK\s*Poli[çc]e\s*No[^0-9]{0,20}([\d/\-]{6,})/i]);
  if (dask) out.dask_police_no = dask;

  const headerDates = parseHeaderRowDates(up);
  const tanzim = headerDates.tanzim_tarihi || parseReversedTanzim(up)
    || toIsoDate(grab(text, [/(?:Tanzim|Düzenleme|Tanzım)\s*Tarihi[^0-9]{0,20}([\d./-]{8,10})/i]))
    || toIsoDate(grab(up, [/(?:TANZIM|DUZENLEME)\s*TARIHI[^0-9]{0,20}([\d./-]{8,10})/]));
  if (tanzim) out.tanzim_tarihi = tanzim;
  const baslangic = headerDates.baslangic_tarihi || toIsoDate(grab(text, [/Ba[şs]lang[ıi][çc]\s*(?:Tarihi)?[^0-9]{0,30}([\d./-]{8,10})/i]))
    // Neova vb. "Başlama Tarihi" yazar
    || toIsoDate(grab(up, [/BASLANGIC\s*(?:TARIHI)?[^0-9]{0,30}([\d./-]{8,10})/, /BASLAMA\s*TARIHI[^0-9]{0,30}([\d./-]{8,10})/]));
  if (baslangic) out.baslangic_tarihi = baslangic;

  const name = regexInsuredName(text, fileName, companies, policyTypes);
  if (name) out.adi_soyadi = name;

  // Plaka: önce etiketli, olmazsa dosya adında, olmazsa metinde plaka kalıbı
  const plate = grab(up, [
    // "PLAKA NO 016 BKS437" → baştaki dolgu sıfırı at, plakayı al
    /PLAKA(?:\s*NO)?\s*:?\s*0?(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})\b/,
  ]) || grab(text, [
    /Plaka[^0-9A-Z]{0,15}(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})/i,
    /(?:Riziko|Ara[çc])[^\n]{0,40}?(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})\b/i,
  ]) || (foldTr(fileName).match(/\b(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})\b/) || [])[1]
    || (up.match(/\b(\d{2}\s?[A-Z]{2,3}\s?\d{2,4})\b/) || [])[1];
  if (plate) out.plaka = plate.replace(/\s+/g, '').toUpperCase();

  const prim = findPrimInText(text);
  if (prim != null) out['brüt_prim'] = prim;

  const cur = up.match(/\b(USD|EUR|GBP)\b/) ? up.match(/\b(USD|EUR|GBP)\b/)[1] : 'TRY';
  out.para_birimi = cur;
  if (cur === 'TRY') out.kur = 1;

  // Açıklama: belge başlığı. Önce metnin EN BAŞINDAKİ büyük harfli başlık
  // (satır sonlarından bağımsız, örn. "MOTORLU KARA TAŞITLARI İHTİYARİ MALİ
  // SORUMLULUK KATILIM ZEYİLNAMESİ"), bulunamazsa başlık içeren ilk satır.
  const BAD_DESC = /(ÜNVAN|UNVAN|ADRES|ACENTE|TCK|VERG[İI]|LEVHA|GSM|TEL|MÜŞTER[İI]|YEN[İI]LEME|EK\s*NO|BRANŞ|BRANS)/i;
  const TITLE_END = '(?:ZEYİLNAMESİ|ZEYİLNAME|POLİÇESİ|SİGORTASI|TEMİNATI|SORUMLULUK|POLİÇE)';
  // Baştaki prim/tutar sızıntısını temizle: "783.74 TL SOMPO..." → "SOMPO..."
  const headRaw = String(text).slice(0, 300).replace(/\s+/g, ' ').trim()
    .replace(/^[\d.,]+\s*(?:TL|TRY|₺|EUR|USD|GBP)?\s+/i, '');
  const title = headRaw.match(new RegExp(`^([A-ZÇĞİÖŞÜ0-9\\s\\-/().]{10,150}?${TITLE_END})(?=\\s|$)`));
  if (title && !BAD_DESC.test(title[1])) {
    out.description = decodeHtmlEntities(title[1].replace(/\s{2,}/g, ' ').trim());
  }
  // Başlık metnin başında değilse tüm metinde ara: TITLE_END ile biten en uzun
  // büyük harfli blok. (Hepiyi vb.'de başlık sayfa ortasında, "Brüt Prim" satırından
  // sonra gelir.)
  if (isEmptyVal(out.description)) {
    const fullText = String(text).replace(/\s+/g, ' ');
    const titleRe = new RegExp(`([A-ZÇĞİÖŞÜ0-9\\s\\-/().]{10,150}?${TITLE_END})(?=\\s|$)`, 'g');
    const matches = [...fullText.matchAll(titleRe)].filter(m => !BAD_DESC.test(m[1]));
    if (matches.length > 0) {
      // En uzun eşleşmeyi al, baştaki prim/sayfa numarasını ve başlık satırı
      // etiketlerini (MÜŞTERİ NO, YENİLEME NO vb.) kes
      const longest = matches.reduce((a, b) => a[1].length >= b[1].length ? a : b);
      const cleaned = longest[1]
        .replace(/^\s*[\d.,]+\s*(?:TL|TRY|₺)?\s*/i, '')
        .replace(/^\s*\d+\s*\/\s*\d+\s+/, '')
        .replace(/\s{2,}/g, ' ').trim();
      out.description = decodeHtmlEntities(cleaned);
    }
  }
  if (isEmptyVal(out.description)) {
    const descCandidates = String(text).split('\n')
      .map(l => l.replace(/\s{2,}/g, ' ').trim())
      .filter(l => l.length >= 10 && l.length <= 120 && !BAD_DESC.test(l))
      .filter(l => /(SİGORTA|SIGORTA|POLİÇE|POLICE|ZEYİLNAME|ZEYILNAME|SORUMLULUK)/i.test(l));
    // Belge türünü söyleyen satır (ZEYİLNAME/POLİÇESİ/SİGORTASI) düz "SİGORTA" geçen satırdan önce gelir
    const strong = descCandidates.find(l => /(ZEYİLNAME|ZEYILNAME|POLİÇESİ|POLICESI|SİGORTASI|SIGORTASI)/i.test(l));
    const pick = strong || descCandidates[0];
    if (pick) out.description = decodeHtmlEntities(pick);
  }

  // Etiketten sonra HARF geçmemeli — "EK BELGE NO ALO 193" gibi yanlış eşleşmeleri eler
  const zeyilNo = grab(up, [/(?:ZEYIL|EK\s*BELGE)\s*NO[^0-9A-Z]{0,15}(\d{1,3})\b/]);
  const zeyilNoNum = zeyilNo != null ? parseInt(zeyilNo, 10) : null;
  // "Zeyil No" sütun başlığı ve standart şartlardaki "fesih/iptal" maddeleri zeyil
  // sayılmaz. Yalnızca dosya adı ya da belgenin başlık bölgesinde (ilk 1500 karakter)
  // "ZEYİLNAME" / tek başına "ZEYİL" geçiyorsa zeyil kabul edilir.
  const upFile = foldTr(fileName);
  const hasZeyilWord = /\b(ZEYIL|ZEYL|ZEYILNAME|IPTAL|IADE|FESIH|TENZIL)\b/.test(upFile) ||
    /\bZEYILNAME\b|\bZEYIL\b(?!\s*NO)/.test(up.slice(0, 1500));
  if (zeyilNoNum != null && zeyilNoNum > 0) {
    out.zeyil_no = zeyilNoNum;
    out.police_zeyil_adi = 'Zeyil';
  } else if (zeyilNoNum === 0) {
    // "Ek Belge No: 0" → belge poliçedir, zeyil no 0 olarak yazılır
    out.zeyil_no = 0;
    out.police_zeyil_adi = 'Poliçe';
  } else if (hasZeyilWord && (zeyilNoNum == null)) {
    out.police_zeyil_adi = 'Zeyil';
  } else {
    out.police_zeyil_adi = 'Poliçe';
  }

  // Ters sıralı tablo değerleri en güvenilir kaynaktır → varsa üzerine yaz
  if (reversedRow.tanzim_tarihi) out.tanzim_tarihi = reversedRow.tanzim_tarihi;
  if (reversedRow.baslangic_tarihi) out.baslangic_tarihi = reversedRow.baslangic_tarihi;
  if (reversedRow.police_no) {
    out.police_no = reversedRow.police_no;
    if (reversedRow.zeyil_no != null) {
      out.zeyil_no = reversedRow.zeyil_no;
      if (reversedRow.zeyil_no === 0 && !hasZeyilWord) {
        out.police_zeyil_adi = 'Poliçe';
      } else if (reversedRow.zeyil_no > 0) {
        out.police_zeyil_adi = 'Zeyil';
      }
    }
  }

  return out;
}

// --- ANA HANDLER ---

const FN_VERSION = 'extractPdfData-v4.2-header-row';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let body = {};
  try { body = await req.json(); } catch (_) {}
  console.log(`[${FN_VERSION}] use_llm=${body?.use_llm === true}`);

  // use_llm YALNIZCA kullanıcı arayüzünden elle "YZ ile ..." butonuna basıldığında true gelir.
  // Otomatik/kuyruk/workflow çağrılarında LLM kullanılmaz — alanlar regex ile çıkarılır.
  const { record_id, file_url, force_extract, ai_prompt, use_llm } = body;
  let extractedData = null;

  try {
    if (!record_id || !file_url) {
      return Response.json({ error: 'Eksik parametreler' }, { status: 400 });
    }

    const recordList = await base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1);
    const record = recordList[0];
    
    if (!record) {
      return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
    }

    await base44.asServiceRole.entities.PolicyRecord.update(record_id, { extraction_status: 'processing' });

    const zeyilTypeGroups = {
      plus: { label: 'Artı Primli', canonical_names: {} },
      minus: { label: 'Eksi Primli', canonical_names: {} },
      zero: { label: 'Pirimsiz', canonical_names: {} }
    };

    let companyId = record.company_id;
    let companyName = record.company_name;
    let policyTypeId = record.policy_type_id;
    let policyTypeName = record.policy_type_name;

    // Şirket/tür tespiti yalnızca eksikse yap. force_extract alanları yeniden çıkarır
    // ama şirket/tür zaten biliniyorsa listeleri prompt'a ekleme (token tasarrufu).
    const needsDetection = !companyId || !policyTypeId;
    let companiesForDetection = [];
    let policyTypesForDetection = [];
    if (needsDetection) {
      [companiesForDetection, policyTypesForDetection] = await Promise.all([
        getCompaniesCached(base44),
        getPolicyTypesCached(base44)
      ]);
    }

    // PDF metnini sunucuda çıkar — LLM'e PDF yerine metin göndererek kredi tasarrufu.
    // Öncelik sırası: 1) Watcher'dan gelen OCR metni (EasyOCR), 2) sunucuda unpdf ile çıkarma
    // İkisi de yetersizse vision LLM'e PDF gönderilir (en pahalı yöntem).
    let pdfText = null;
    const preOcrText = record.extracted_data?._ocr_text;
    if (preOcrText && typeof preOcrText === 'string' && preOcrText.length >= 800) {
      pdfText = preOcrText.slice(0, MAX_TEXT_CHARS);
      console.log(`Watcher OCR metni kullanılıyor: ${preOcrText.length} karakter (PDF gönderilmiyor)`);
    } else {
      pdfText = await extractPdfText(file_url);
    }
    console.log(pdfText
      ? `Metin modu: ${pdfText.length} karakter (PDF gönderilmiyor)`
      : 'Vision modu: metin çıkarılamadı, PDF gönderiliyor');

    // 1. Eksik alanları + (gerekiyorsa) şirket & tür tespitini TEK LLM çağrısında yap
    const existingData = record.extracted_data || {};
    let extractionResult;
    if (use_llm) {
      extractionResult = await extractMissingFields(
        base44, existingData, STANDARD_EXTRACTION_FIELDS, file_url,
        ai_prompt || record.ai_prompt, zeyilTypeGroups,
        needsDetection ? companiesForDetection : null,
        needsDetection ? policyTypesForDetection : null,
        pdfText
      );
    } else {
      // KREDİSİZ MOD: regex ile çıkarım. Mevcut/elle girilen değerler korunur.
      const [allCompanies, allTypes] = needsDetection
        ? [companiesForDetection, policyTypesForDetection]
        : await Promise.all([getCompaniesCached(base44), getPolicyTypesCached(base44)]);
      const customPatterns = await base44.asServiceRole.entities.ExtractionPattern.filter({ is_active: true }, 'priority', 200).catch(() => []);
      const patternData = applyCustomPatterns(pdfText, customPatterns, companyId, policyTypeName);
      const regexData = { ...regexExtractFields(pdfText, record.file_name, allCompanies, allTypes), ...patternData };
      // force_extract (UI "Kredisiz Çıkar" butonu): elle girilenler hariç tüm alanları
      // yeniden yaz — aksi halde eski/yanlış değerler korunur ve buton işe yaramaz.
      const manualKeys = new Set(Array.isArray(existingData._manual_fields) ? existingData._manual_fields : []);
      const merged = { ...existingData };
      for (const [k, v] of Object.entries(regexData)) {
        if (manualKeys.has(k)) continue;
        if (force_extract || isEmptyVal(merged[k])) merged[k] = v;
      }
      if (force_extract) {
        delete merged._auto_filled;
        // Regex'in bulamadığı, elle girilmemiş eski değerler de temizlenir (bayat veri kalmasın)
        for (const f of STANDARD_EXTRACTION_FIELDS) {
          if (!manualKeys.has(f.key) && !(f.key in regexData)) merged[f.key] = null;
        }
      }
      extractionResult = { extracted_data: merged };
      if (needsDetection) {
        // Dosya adında şirket yoksa PDF metninden (etiket / başlık bölgesi) bul
        extractionResult.detected_company_id =
          (matchCompanyByName(record.file_name, allCompanies) || matchCompanyInText(pdfText, allCompanies))?.id || null;
        extractionResult.detected_policy_type_name = matchTypeByName(record.file_name, merged.description, allTypes)?.name || null;
      }
      console.log(`[REGEX-MODE] ${record.file_name} → ${Object.keys(regexData).length} alan (LLM çağrılmadı)`);
    }
    extractedData = extractionResult.extracted_data;
    // Ham PDF/OCR metni asla veritabanına geri yazılmaz (kayıt boyutu + okuma kotası).
    // pdfText yukarıda zaten hafızada kullanıldı.
    delete extractedData._ocr_text;

    // LLM bazen plaka için literal "null" string'i döndürüyor → gerçek boş değere çevir
    if (typeof extractedData.plaka === 'string' && extractedData.plaka.trim().toLowerCase() === 'null') {
      extractedData.plaka = null;
    }
    // Plaka boşsa dosya adından kurtarmayı dene (örn: "HALIL HENTES 16BFH523 TRF IPTAL.pdf")
    if (isEmptyVal(extractedData.plaka)) {
      const fnameUpper = String(record.file_name || '').toUpperCase().replace(/[İI]/g, 'I');
      const plateMatch = fnameUpper.match(/\b(\d{2}[A-Z]{1,3}\d{2,4})\b/);
      if (plateMatch) {
        extractedData.plaka = plateMatch[1];
        const afPlaka = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
        if (!afPlaka.includes('plaka')) afPlaka.push('plaka');
        extractedData._auto_filled = afPlaka;
      }
    }

    // SİGORTALI (adi_soyadi) boşsa PDF metninden kurtar.
    // LLM bazen yıldızlı/maskeli adları (örn: İ*******N) null olarak döndürüyor.
    if (isEmptyVal(extractedData.adi_soyadi) && pdfText) {
      const text = String(pdfText);
      let sigortaliVal = null;

      // Yöntem 1: Normal format — "ADI SOYADI/ÜNVANI : İ*******N"
      const m1 = text.match(/ADI\s*SOYADI[^\n:]*:\s*([^\n]+)/i);
      if (m1 && m1[1]) {
        let val = m1[1].trim();
        const cutMatch = val.match(/\s+(?:ADRES|TCK|VERGİ|SİGORTA|POLİÇE|TANZİM|BAŞLANGIÇ|BRÜT|NET)\b/i);
        if (cutMatch) val = val.substring(0, cutMatch.index).trim();
        if (val.length >= 2 && !/^(null|boş|yok|-|_+)$/i.test(val)) sigortaliVal = val;
      }

      // Yöntem 2: Ters format — PDF tablo okuma değerleri etiketten önce verir
      // ": İ********N : Y******M / B***A ADI SOYADI/ÜNVANI ADRES"
      // İlk colon ile ADI SOYADI arasındaki İLK değer = sigortalı adı
      if (!sigortaliVal) {
        const m2 = text.match(/:\s*([^:\n]+?)(?:\s*:[^:\n]*?)?\s*ADI\s*SOYADI/i);
        if (m2 && m2[1]) {
          let val = m2[1].trim();
          if (val.length >= 2 && !/^(null|boş|yok|-|_+)$/i.test(val)) sigortaliVal = val;
        }
      }

      if (sigortaliVal) {
        extractedData.adi_soyadi = decodeHtmlEntities(sigortaliVal);
        const afSig = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
        if (!afSig.includes('adi_soyadi')) afSig.push('adi_soyadi');
        extractedData._auto_filled = afSig;
      }
    }

    // PRİM DOĞRULAMA: LLM Türk sayı formatını bazen yanlış okuyor ("9.861,10" → 9.86).
    // PDF metninde BRÜT PRİM tutarı bulunuyorsa onu esas al.
    if (pdfText) {
      const textPrim = findPrimInText(pdfText);
      const llmPrim = parseAmountSmart(extractedData.brüt_prim);
      if (textPrim != null && Math.abs(textPrim) >= 1) {
        const mismatch = llmPrim == null || Math.abs(Math.abs(llmPrim) - Math.abs(textPrim)) > 0.05;
        if (mismatch) {
          console.log(`Prim düzeltildi: LLM=${llmPrim} → PDF metni=${textPrim}`);
          // İşareti (negatif/pozitif) LLM'in kararına bırak — iptal/iade mantığı sonra çalışıyor
          extractedData.brüt_prim = (llmPrim != null && llmPrim < 0) ? -Math.abs(textPrim) : Math.abs(textPrim);
        }
      }
    }

    // DÖVİZLİ PRİM → GÜNÜN KURU: Para birimi döviz ise günün kuru çekilir ve kur
    // alanına yazılır. brüt_prim orijinal dövizde kalır; tüm görüntüleme/raporlar
    // prim × kur ile TL gösterir (formatValue ve getPrimTRY bu çarpımı yapar).
    {
      const primCurrency = String(extractedData.para_birimi || '').toUpperCase();
      if (['EUR', 'USD', 'GBP'].includes(primCurrency)) {
        const existingKur = extractedData.kur;
        const hasValidKur = typeof existingKur === 'number' && existingKur > 1;
        if (!hasValidKur) {
          const rate = await fetchCurrentRate(primCurrency);
          if (rate && rate > 1) {
            extractedData.kur = rate;
            extractedData.kur_source = 'live';
            const af = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
            if (!af.includes('kur')) af.push('kur');
            extractedData._auto_filled = af;
            console.log(`[CURRENCY] ${primCurrency} kuru ayarlandı: ${rate} TRY`);
          }
        }
      }
    }

    // BELGE TÜRÜ DOĞRULAMA: PDF'de "ZEYİL NO: 0" yazıyorsa belge zeyil değil, poliçedir.
    if (pdfText) {
      const upText = String(pdfText).toLocaleUpperCase('tr-TR').replace(/İ/g, 'I');
      // "ZEYİL NO: 0" etiketi ya da poliçe/yenileme no'nun "/0" ile bitmesi (139792277/0)
      // → zeyil sırası 0, yani belge poliçedir.
      const isZeyilNoZero = /ZEYIL\s*NO[^0-9\-]{0,15}0(?![0-9])/.test(upText) ||
        /\/0(?![0-9])/.test(String(extractedData.police_no || ''));
      const hasCancelWord = /\b(IPTAL|IADE|FESIH|TENZIL|ZEYILNAME)\b/.test(upText);
      if (isZeyilNoZero && !hasCancelWord) {
        extractedData.police_zeyil_adi = 'Poliçe';
        extractedData.document_type = 'Poliçe';
        extractedData.zeyil_no = null;
        extractedData.zeyil_type = null;
      }
    }

    const documentTitle = extractedData.description || null;

    // BİLGİLENDİRME METNİ TESPİTİ: Belge aslında poliçe değil, "Bilgilendirme Metni"
    // (örn: "NEOVA GENİŞLETİLMİŞ KASKO SİGORTASI BİLGİLENDİRME METNİ") ise işaretle ki
    // dashboard'da acil uyarı olarak gösterilsin.
    const titleForCheck = String(documentTitle || '').toLocaleLowerCase('tr-TR');
    const isBilgilendirme = /bilgilendirme\s*metni|bilgilendirme\s*formu/.test(titleForCheck);
    if (isBilgilendirme) {
      extractedData._is_bilgilendirme = true;
    } else if (extractedData._is_bilgilendirme) {
      delete extractedData._is_bilgilendirme;
    }

    // 2. Şirket tespiti (aynı çağrıdan gelen sonuç) — yalnızca eksikse
    if (!companyId) {
      if (!documentTitle) {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'PDF\'den poliçe açıklaması çıkarılamadı.'
        });
        return Response.json({ success: true, message: 'Açıklama tanımlaması gerekli.' });
      }

      const detectedCompany = companiesForDetection.find(c => c.id === extractionResult.detected_company_id) || null;
      if (detectedCompany) {
        companyId = detectedCompany.id;
        companyName = detectedCompany.name;
      } else {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Şirket tanımlanamadı.'
        });
        return Response.json({ success: true, message: 'Şirket tanımlaması gerekli.' });
      }
    }

    // 3. ŞABLON EŞLEŞTİRME KALDIRILDI - DOĞRUDAN DEVAM EDİYOR

    // 4. Tür tanımlaması (aynı çağrıdan gelen sonuç) — yalnızca eksikse
    if (!policyTypeId) {
      if (!documentTitle) {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Tür tanımlanamadı.'
        });
        return Response.json({ success: true, message: 'Tür tanımlaması gerekli.' });
      }

      const detectedType = policyTypesForDetection.find(pt => normalizeText(pt.name) === normalizeText(extractionResult.detected_policy_type_name || '')) || null;
      if (detectedType) {
        policyTypeId = detectedType.id;
        policyTypeName = detectedType.name;
      } else {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Poliçe türü tanımlanamadı.'
        });
        return Response.json({ success: true, message: 'Tür tanımlaması gerekli.' });
      }
    }

    // 5. Zeyil türünü belirle (şablon olmadan, doğrudan LLM + akıllı kurallarla)
    let zeyilResult = determineZeyilType(extractedData, zeyilTypeGroups);

    // 6. İPTAL/İADE KONTROLÜ - Negatif primli belgeleri otomatik Zeyil olarak işaretle
    // Yalnızca belge türünü tanımlayan alanlara bak — öneriler/özel şartlar gibi serbest
    // metinlerdeki "iptal" kelimesi (örn. "poliçenin iptaline yol açabilir") yanlış pozitif veriyordu.
    const fullText = [extractedData.police_zeyil_adi, extractedData.zeyil_konusu, extractedData.description]
      .filter(Boolean).join(' ').toLocaleLowerCase('tr-TR');
    const isRefundDoc = fullText.includes('iade') || fullText.includes('iptal') || 
                         fullText.includes('devir') || fullText.includes('fesih') || 
                         fullText.includes('tenzil') || fullText.includes('satis') ||
                         fullText.includes('satış') || fullText.includes('pirimsiz');
    
    const _primKeys = ['brüt_prim', 'brut_prim', 'prim', 'prim_tutarı', 'prim_tutari', 'net_prim', 'zeyil_prim', 'zeyil_poliçe_primi', 'zeyil_police_primi', 'toplam_prim'];
    let _primVal = null;
    for (const k of _primKeys) {
      const v = extractedData[k];
      if (v != null && v !== '' && v !== 'NULL') {
        const p = parseFloat(String(v).replace(/,/g, '.').replace(/[^0-9.\-]/g, ''));
        if (!isNaN(p)) { _primVal = p; break; }
      }
    }
    const totalPrim = _primVal ?? 0;
    const isNegativePrim = totalPrim < 0;
    
    // Sistemin varsaydığı (PDF'de olmayıp bizim değiştirdiğimiz) alanı işaretle
    const markAutoFilled = (key) => {
      const af = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!af.includes(key)) af.push(key);
      extractedData._auto_filled = af;
    };

    // İptal/iade belgesi veya negatif prim → Zeyil olarak işaretle
    if ((isRefundDoc || isNegativePrim) && zeyilResult.document_type !== 'Zeyil') {
      zeyilResult = { document_type: 'Zeyil', zeyil_type: 'minus' };
      // Prim pozitifse negatife çevir
      if (totalPrim > 0) {
        extractedData.brüt_prim = -Math.abs(totalPrim);
        markAutoFilled('brüt_prim');
      }
    } else if (isRefundDoc && zeyilResult.document_type === 'Zeyil') {
      // Zaten Zeyil ise sadece prim kontrolü yap
      const currentPrim = parseFloat(extractedData.brüt_prim || extractedData.prim || 0);
      if (currentPrim > 0) {
        extractedData.brüt_prim = -Math.abs(currentPrim);
        markAutoFilled('brüt_prim');
      }
      zeyilResult.zeyil_type = extractedData.brüt_prim === 0 ? 'zero' : extractedData.brüt_prim < 0 ? 'minus' : 'plus';
    }

    // 6.5. POLİÇE NO BAZLI MÜKERRER KONTROLÜ
    // Aynı poliçe numarasına sahip (ve aynı belge türü/zeyil no) başka bir kayıt varsa bunu 'duplicate' işaretle.
    const policeNoRaw = extractedData.police_no || extractedData.policeno || '';
    const policeNo = String(policeNoRaw).replace(/\s/g, '').trim();
    const zeyilNoRaw = extractedData.zeyil_no ?? '';
    const zeyilNo = String(zeyilNoRaw).replace(/\s/g, '').trim();
    let isDuplicate = false;
    if (policeNo) {
      const sameNoRecords = await withRateLimitRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter({ 'extracted_data.police_no': policeNo }, null, 50)
      ).catch(() => []);
      const conflict = (sameNoRecords || []).find(r => {
        if (r.id === record_id) return false;
        if (r.extraction_status === 'duplicate' || r.extraction_status === 'failed') return false;
        const rZeyil = String(r.extracted_data?.zeyil_no ?? '').replace(/\s/g, '').trim();
        // Aynı poliçe no + aynı zeyil no (ikisi de boşsa da eşleşir) = mükerrer
        return rZeyil === zeyilNo;
      });
      if (conflict) isDuplicate = true;
    }

    // 6.6. MÜKERRER İSE: SİLME/İŞARETLEME YOK — kaydı normal tamamla ama
    // mükerrer bilgisini işaretle ki kullanıcı onay verip silebilsin.
    if (isDuplicate) {
      const conflictRecord = (await withRateLimitRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter({ 'extracted_data.police_no': policeNo }, null, 50)
      ).catch(() => []) || []).find(r => {
        if (r.id === record_id) return false;
        if (r.extraction_status === 'duplicate' || r.extraction_status === 'failed') return false;
        const rZeyil = String(r.extracted_data?.zeyil_no ?? '').replace(/\s/g, '').trim();
        return rZeyil === zeyilNo;
      });
      // Mükerrer işaretini extracted_data içine koy — kayıt completed olarak kalır
      extractedData._duplicate_of = conflictRecord?.id || null;
      extractedData._duplicate_police_no = policeNo;
    }

    // 6.7. ZORUNLU ALAN KONTROLÜ — herhangi bir zorunlu alan çıkarılamadıysa
    // kaydı "completed" yapma, "pending" (Bekliyor) durumunda bırak ki tamamlansın.
    const requiredFieldKeys = STANDARD_EXTRACTION_FIELDS.filter(f => f.is_required).map(f => f.key);
    // FERDİ KAZA (FK) poliçelerinde PDF'de sigortalı adı yazmaz — boşsa
    // "POLİÇEDE YAZMIYOR" ile doldur ve zorunlu kabul etme.
    const typeNormEarly = normalizeText(policyTypeName || '');
    const isFerdiKaza = ['ferdikaza', 'fk'].some(k => typeNormEarly === k || typeNormEarly.includes('ferdikaza'));
    if (isFerdiKaza && isEmptyVal(extractedData.adi_soyadi)) {
      extractedData.adi_soyadi = 'POLİÇEDE YAZMIYOR';
      const af = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!af.includes('adi_soyadi')) af.push('adi_soyadi');
      extractedData._auto_filled = af;
    }
    // TANZİM TARİHİ OTOMATİK ATAMA: Poliçede tanzim tarihi yoksa başlangıç tarihini
    // tanzim tarihi olarak kullan ve sistem verisi olarak işaretle.
    if (isEmptyVal(extractedData.tanzim_tarihi)) {
      const baslangic = extractedData.baslangic_tarihi || extractedData.başlangıç_tarihi || extractedData.baslangıc_tarihi;
      if (!isEmptyVal(baslangic)) {
        extractedData.tanzim_tarihi = baslangic;
        const afTanzim = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
        if (!afTanzim.includes('tanzim_tarihi')) afTanzim.push('tanzim_tarihi');
        extractedData._auto_filled = afTanzim;
      }
    }
    // PARA BİRİMİ OTOMATİK ATAMA: PDF'den para birimi çıkarılamadıysa ve prim 0
    // (Pirimsiz zeyil) ise TRY kabul et ve sistem verisi olarak işaretle.
    if (isEmptyVal(extractedData.para_birimi) && totalPrim === 0) {
      extractedData.para_birimi = 'TRY';
      if (isEmptyVal(extractedData.kur)) extractedData.kur = 1;
      const afPb = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!afPb.includes('para_birimi')) afPb.push('para_birimi');
      extractedData._auto_filled = afPb;
    }

    const missingRequired = requiredFieldKeys.filter(k => {
      // DASK poliçelerinde dask_police_no varsa police_no zorunlu değildir
      if (k === 'police_no' && !isEmptyVal(extractedData.dask_police_no)) return false;
      return isEmptyVal(extractedData[k]);
    });
    // KOŞULLU ZORUNLU ALANLAR:
    // - Plaka: yalnızca araç poliçelerinde (Trafik, Kasko, İMM, Koltuk vb.) zorunlu
    // - Zeyil No: yalnızca belge "Zeyil" ise zorunlu
    const typeNorm = normalizeText(policyTypeName || '');
    const isVehiclePolicy = ['trafik', 'kasko', 'imm', 'koltuk', 'arac', 'motorlutasit', 'zmms'].some(k => typeNorm.includes(k));
    if (isVehiclePolicy && isEmptyVal(extractedData.plaka) && !missingRequired.includes('plaka')) {
      missingRequired.push('plaka');
    }
    // ZEYİL NO OTOMATİK ATAMA: Belge kesin Zeyil ama zeyil_no boşsa, aynı poliçe
    // numarasında daha önce kullanılan en yüksek zeyil_no'yu bul → +1 ver. Hiç yoksa 1.
    // Bizim atadığımızı işaretle (UI farklı renkte gösterir).
    if (zeyilResult.document_type === 'Zeyil' && isEmptyVal(extractedData.zeyil_no)) {
      const policeNoForZeyil = String(extractedData.police_no || extractedData.policeno || '').replace(/\s/g, '').trim();
      let nextZeyilNo = 1;
      if (policeNoForZeyil) {
        const sameNo = await withRateLimitRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.filter({ 'extracted_data.police_no': policeNoForZeyil }, null, 100)
        ).catch(() => []);
        const usedNos = (sameNo || [])
          .filter(r => r.id !== record_id)
          .map(r => parseInt(String(r.extracted_data?.zeyil_no ?? '').trim(), 10))
          .filter(n => !isNaN(n) && n > 0);
        if (usedNos.length > 0) nextZeyilNo = Math.max(...usedNos) + 1;
      }
      extractedData.zeyil_no = nextZeyilNo;
      const autoFilled = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!autoFilled.includes('zeyil_no')) autoFilled.push('zeyil_no');
      extractedData._auto_filled = autoFilled;
    }
    // Kayıt seviyesindeki zorunlu alanlar (Şirket, Ana Tür, Belge Türü) da eksikse Bekliyor'da kalsın
    const missingLabelsExtra = [];
    if (isEmptyVal(companyId)) missingLabelsExtra.push('ŞİRKET');
    if (isEmptyVal(policyTypeId)) missingLabelsExtra.push('ANA TÜR');
    if (isEmptyVal(zeyilResult.document_type)) missingLabelsExtra.push('BELGE TÜRÜ');
    if (missingRequired.length > 0 || missingLabelsExtra.length > 0) {
      const missingLabels = [
        ...STANDARD_EXTRACTION_FIELDS
          .filter(f => missingRequired.includes(f.key))
          .map(f => f.label),
        ...missingLabelsExtra
      ]
        .join(', ');
      // Veri çıkarıldı ama bazı zorunlu alanlar eksik. Bu bir hata DEĞİL — kaydı
      // "incomplete_data" (Veri Eksik) durumuna al ki ayrı gösterilsin ve manuel
      // tamamlanabilsin (otomatik retry bunu tekrar tekrar denemez).
      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extracted_data: extractedData,
        company_id: companyId,
        company_name: companyName,
        policy_type_id: policyTypeId,
        policy_type_name: policyTypeName,
        document_type: zeyilResult.document_type,
        zeyil_type: zeyilResult.zeyil_type,
        extraction_status: 'incomplete_data',
        extraction_error: `Eksik alan(lar): ${missingLabels}`
      });
      return Response.json({ success: true, message: `Veri eksik: ${missingLabels}`, missing_fields: missingRequired });
    }

    // 7. Sonuçları kaydet (şablon alanları olmadan)
    const updatePayload = {
      extracted_data: extractedData,
      company_id: companyId,
      company_name: companyName,
      policy_type_id: policyTypeId,
      policy_type_name: policyTypeName,
      document_type: zeyilResult.document_type,
      zeyil_type: zeyilResult.zeyil_type,
      extraction_status: 'completed',
      extraction_error: null
    };

    await withRateLimitRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.update(record_id, updatePayload)
    );

    console.log('Şablonsuz çıkarma tamamlandı:', { 
      company: companyName, 
      type: policyTypeName, 
      docType: zeyilResult.document_type, 
      zeyilType: zeyilResult.zeyil_type,
      prim: extractedData.brüt_prim 
    });

    return Response.json({ success: true, extracted_data: extractedData });
  } catch (error) {
    console.error('Extraction error:', error.message);
    // Geçici hız limiti / sunucu hataları (429, 502, rate limit) kaydı bozmuyor —
    // bu durumda "Hatalı" yapma, "Bekliyor"a al ki otomatik kuyruk tekrar denesin.
    const msg = String(error?.message || '').toLowerCase();
    const isTransient = error?.status === 429 || error?.status === 500 || error?.status === 502 ||
      msg.includes('rate limit') || msg.includes('429') || msg.includes('500') || msg.includes('502') ||
      msg.includes('invalid file attachment') || msg.includes('timeout') || msg.includes('fetch');
    if (record_id) {
      // Geçici hata + veri zaten çıkarılmışsa: "pending_save" (Kaydedilecek) — sadece
      // yazma adımı kaldı, baştan işlemeye gerek yok. Veri yoksa normal "pending".
      let transientStatus = 'pending';
      if (isTransient && typeof extractedData === 'object' && extractedData) {
        const realKeys = Object.keys(extractedData).filter(k => !k.startsWith('_'));
        const hasData = realKeys.some(k => {
          const v = extractedData[k];
          return v != null && v !== '' && String(v).toUpperCase() !== 'NULL';
        });
        if (hasData) transientStatus = 'pending_save';
      }
      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: isTransient ? transientStatus : 'failed',
        extraction_error: isTransient ? null : error.message
      }).catch(() => {});
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});