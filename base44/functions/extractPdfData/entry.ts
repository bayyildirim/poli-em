import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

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

// --- SSRF KORUMASI ---
// Kayıttaki dosya adresi kullanıcı kontrolünde olabildiği için sunucu yalnızca
// herkese açık https adreslerine istek atar; iç ağ / loopback / metadata adresleri reddedilir.
const BLOCKED_HOST_SUFFIXES = ['.local', '.localhost', '.internal', '.intranet', '.corp', '.home.arpa'];

const isPrivateIpv4 = (host) => {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return a >= 224;
};

const assertPublicHttpsUrl = (raw) => {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return null;
  if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some(s => host.endsWith(s))) return null;
  if (host.includes(':')) return null;
  if (isPrivateIpv4(host)) return null;
  return url.href;
};

// --- SSRF: DNS ÇÖZÜMLEMESİ ---
// Metin kontrolü tek başına yetmez: kullanıcı kendi alan adını iç ağa yönlendirebilir.
// Bu yüzden adres, istek atılmadan ÖNCE gerçekten çözümlenir ve dönen tüm IP'ler denetlenir.
const isPrivateIp = (ip) => {
  const v = String(ip || '').trim().toLowerCase();
  if (!v) return true;
  if (!v.includes(':')) return isPrivateIpv4(v);
  if (v === '::1' || v === '::') return true;
  if (v.startsWith('fe80') || v.startsWith('fc') || v.startsWith('fd')) return true; // link-local + unique local
  if (v.startsWith('::ffff:')) return isPrivateIpv4(v.slice(7));
  return false;
};

const resolveHostIps = async (host) => {
  try {
    if (typeof Deno !== 'undefined' && typeof Deno.resolveDns === 'function') {
      const [a, aaaa] = await Promise.all([
        Deno.resolveDns(host, 'A').catch(() => []),
        Deno.resolveDns(host, 'AAAA').catch(() => [])
      ]);
      const all = [...a, ...aaaa].map(String);
      if (all.length > 0) return all;
    }
  } catch (_) {}
  // Çözümleyici yedeği (DNS-over-HTTPS)
  const ips = [];
  for (const type of ['A', 'AAAA']) {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`);
    if (!res.ok) continue;
    const json = await res.json().catch(() => null);
    for (const answer of json?.Answer || []) {
      if (answer?.type === 1 || answer?.type === 28) ips.push(String(answer.data));
    }
  }
  return ips;
};

const assertResolvedPublicHost = async (safeUrl) => {
  const host = new URL(safeUrl).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const ips = await resolveHostIps(host);
  if (ips.length === 0) throw new Error('Adres çözümlenemedi');
  if (ips.some(isPrivateIp)) throw new Error('Geçersiz dosya adresi');
};

// --- PDF METİN ÇIKARIMI (KREDİ TASARRUFU) ---
const MIN_USABLE_TEXT_LENGTH = 800;
const MAX_TEXT_CHARS = 15000;

const DATA_PATTERNS = [
  /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,3}(?:\.\d{3})*,\d{2}\s*(?:TL|TRY|₺)?\b/g,
  /\b\d{2}[A-Z]{1,3}\d{2,4}\b/g,
  /\b\d{10,}\b/g,
  /\b\d{1,2}[A-Z]{1,3}\s?\d{2,4}\b/g,
];

function scorePage(text) {
  let score = 0;
  for (const pat of DATA_PATTERNS) {
    const matches = String(text || '').match(pat);
    if (matches) score += matches.length;
  }
  return score;
}

// Yeni yüklenen dosyaların genel adresi birkaç saniye ulaşılamaz olabilir;
// bu yüzden PDF indirme birkaç kez denenir.
async function fetchPdfBuffer(fileUrl) {
  const safeUrl = assertPublicHttpsUrl(fileUrl);
  if (!safeUrl) throw new Error('Geçersiz dosya adresi');
  await assertResolvedPublicHost(safeUrl);
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(safeUrl);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      lastError = new Error(`HTTP ${res.status}`);
    } catch (error) {
      lastError = error;
    }
    await wait(1500 * (attempt + 1));
  }
  throw lastError || new Error('PDF indirilemedi');
}

async function extractPdfText(fileUrl) {
  try {
    const buffer = await fetchPdfBuffer(fileUrl);
    const { extractText, getDocumentProxy } = await import('npm:unpdf@0.12.1');
    const pdf = await getDocumentProxy(buffer);
    // PDF içerik akışı sütunları karıştırabilir. Metni sayfadaki gerçek
    // koordinatlarına göre satır satır okuyarak etiket/değer ilişkisini koru.
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const rows = [];
      for (const item of content.items) {
        if (!item.str?.trim()) continue;
        const y = item.transform[5];
        let row = rows.find(r => Math.abs(r.y - y) < 2);
        if (!row) { row = { y, items: [] }; rows.push(row); }
        const fontSize = Math.abs(item.transform?.[3]) || item.height || 0;
        const width = item.width || (fontSize ? fontSize * 0.5 * item.str.length : 0);
        row.items.push({ x: item.transform[4], text: item.str, width, fontSize });
      }
      pages.push(rows.sort((a, b) => b.y - a.y).map((r) => {
        const sorted = r.items.sort((a, b) => a.x - b.x);
        // Aynı satırdaki parçalar arasında GERÇEK boşluk yoksa birleştir.
        // Aksi halde tek kelime parçalara bölünüp yanlış heceleniyordu ("PAT İM GÜ VENDE").
        let line = '';
        sorted.forEach((item, i) => {
          if (i > 0) {
            const prev = sorted[i - 1];
            const gap = item.x - (prev.x + prev.width);
            const size = Math.max(prev.fontSize || 0, item.fontSize || 0, 6);
            if (gap > size * 0.25 && !line.endsWith(' ') && !item.text.startsWith(' ')) line += ' ';
          }
          line += item.text;
        });
        return line;
      }).join('\n'));
    }
    let clean = pages.join('\n\n').replace(/[ \t]+/g, ' ').trim();
    if (!clean) {
      const mergedRes = await extractText(pdf, { mergePages: true }).catch(() => null);
      clean = String(mergedRes?.text || '').replace(/[ \t]+/g, ' ').trim();
    }
    // Bazı fontlarda (özellikle Anadolu Sigorta PDF'lerinde) Türkçe harfler (ÇĞİÖŞÜçğıöşü)
    // kelimenin geri kalanından ayrı, tek harfli metin öğesi olarak çıkar ("YUSUF SEV İ N Ç", "B İ RLE Ş İ K", "ARA Ç LAR").
    // Yalnızca tek harf olarak ayrılmış Türkçe karakterleri ve sonrasındaki sonek parçasını birleştir:
    clean = fixBrokenTurkishWords(clean);
    const labels = ['POLİÇESİ', 'POLİÇE', 'SERTİFİKASI', 'SERTİFİKA', 'ZEYİLNAMESİ', 'ZEYLNAMESİ', 'SİGORTASI', 'SİGORTA', 'SİGORTALI', 'NUMARASI', 'DÜZENLENME', 'DÜZENLEME', 'BAŞLANGIÇ', 'BAŞLAMA', 'BİTİŞ', 'TANZİM', 'TARİHİ', 'TUTARI', 'PRİMİ', 'PRİM', 'BRÜT', 'ÖDENECEK', 'TUTAR', 'ÜNVANI', 'ANONİM', 'TÜRK', 'ŞİRKETİ', 'TEMİNATLI', 'TEMİNATI', 'EŞYA', 'BİNA'];
    for (const label of labels) {
      const letters = [...label].map(c => ({ 'İ': '[İIıi]', 'I': '[İIıi]', 'Ç': '[Çç]', 'Ş': '[Şş]', 'Ğ': '[Ğğ]', 'Ü': '[Üü]', 'Ö': '[Öö]' }[c] || c));
      const re = new RegExp('(?<![A-Za-zÇĞİıÖŞÜçğöşü])' + letters.join('[ \\t]*') + '(?![A-Za-zÇĞİıÖŞÜçğöşü])', 'gi');
      clean = clean.replace(re, m => /[ \t]/.test(m) ? label : m);
    }
    console.log(`Konum tabanlı okuma: ${pages.length} sayfa, ${clean.length} karakter`);
    // Kısa zeyiller ve az sayılı sayfalar atılmaz; regex metni LLM sınırıyla kesilmez.
    return clean || null;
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

const decodeHtmlEntities = (str) => String(str)
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/[ĜĠĢ]/g, 'İ').replace(/[ĝġģ]/g, 'ı')
  .replace(/[ŜŠŚȘ]/g, 'Ş').replace(/[ŝšśș]/g, 'ş')
  .replace(/[ĆČĈ]/g, 'Ç').replace(/[ćčĉ]/g, 'ç')
  .replace(/[Ǧ]/g, 'Ğ').replace(/[ǧ]/g, 'ğ')
  .replace(/[ŪŬŮ]/g, 'Ü').replace(/[ūŭů]/g, 'ü')
  .replace(/[ŌŎŐ]/g, 'Ö').replace(/[ōŏő]/g, 'ö');

const isEmptyVal = (v) => v === undefined || v === null || String(v).trim() === '' || String(v).trim().toUpperCase() === 'NULL';

// Mükerrer tespiti: aynı poliçe no'ya sahip iki belge ancak AYNI belge türünde
// (Poliçe/Poliçe veya Zeyil/Zeyil) ve AYNI zeyil numarasında mükerrerdir.
// Zeyil numarası belgede yazmıyorsa (boş) eşleşme yapılmaz; aksi halde bir poliçe
// ile bir zeyil aynı kayıt sanılıyordu.
const normZeyilKey = (zeyilNo, documentType) => {
  const digits = String(zeyilNo ?? '').replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (documentType === 'Poliçe') return '0';
  return digits || '';
};

const findConflictRecord = (records, recordId, documentType, zeyilNo) => {
  const key = normZeyilKey(zeyilNo, documentType);
  if (!key) return null;
  return (records || []).find(r => {
    if (r.id === recordId) return false;
    if (r.extraction_status === 'duplicate' || r.extraction_status === 'failed') return false;
    if ((r.document_type || null) !== (documentType || null)) return false;
    return normZeyilKey(r.extracted_data?.zeyil_no, r.document_type) === key;
  }) || null;
};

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
  { key: 'description', label: 'AÇIKLAMA', type: 'text', extraction_hint: 'Belgenin EN ÜSTÜNDEKİ başlığı (örn: "SOMPO SİGORTA TRAFİK SİGORTA POLİÇESİ", "KARAYOLLARI MOTORLU ARAÇLAR ZORUNLU MALİ SORUMLULUK SİGORTASI POLİÇESİ"). Teminat/açıklama PARAGRAFLARINI yazma: "…beyanına istinaden işbu poliçede belirtilen…", "…tarafından…", genel şartlar ve teminat listeleri AÇIKLAMA değildir.', is_required: true },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Belgenin düzenleme / düzenlenme / tanzim tarihi (YYYY-MM-DD). İptal/fesih/iade ek belgelerinde poliçe başlangıç veya iptal yürürlük tarihini DEĞİL, mutlaka "Düzenlenme Tarihi ve Saati / Düzenleme Tarihi / Tanzim Tarihi" alanındaki tarihi al.', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Kapsam başlangıç tarihi (YYYY-MM-DD)', is_required: true },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalı ad-soyad veya ünvanı. SADECE SİGORTALI bölümündeki "ADI/ÜNVANI" veya "ADI SOYADI/ÜNVANI" değerini al. Belgede hem "SİGORTA ETTİREN" hem "SİGORTALI" bölümü varsa MUTLAKA "SİGORTALI" bölümünü kullan (ikisi farklı kişi/kurum olabilir); "SİGORTALI" bölümü yoksa "SİGORTA ETTİREN" bölümünü kullan. "TEK.PER.ADI SOYADI", "Teknik Personel Adı Soyadı", "Düzenleyen Personel Ad Soyad" ve "Acente Ünvanı" (örn: SELİM YILDIRIM, NAGİHAN YILDIRIM, TSY SİGORTA) acente/personel bilgisidir — ASLA sigortalı olarak yazma. YILDIZLI/MASKELİ adlar (örn: İ*******N, A*****Y) GEÇERLİDİR — yıldızlarıyla AYNEN yaz, ASLA null yapma.', is_required: true },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Poliçe no (rakam+çizgi, sıfırları koru). DASK\'ta "Sigorta Şirketi Poliçe No" al, boşsa null ver. Hayat/Sertifika belgelerinde "Sertifika Numarası" al ("Aracı Sicil No", "Müşteri İletişim Merkezi" veya "Telefon No" ASLA alma).', is_required: true },
  { key: 'dask_police_no', label: 'DASK POLİÇE NO', type: 'text', extraction_hint: 'Sadece DASK (Zorunlu Deprem) poliçelerinde: "DASK Poliçe No" alanının değeri. Diğer poliçe türlerinde null.', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası (örn: 34ABC123). RİZİKO/ARAÇ satırına bak.', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt prim (negatif=İADE/İPTAL)', is_required: true },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'TRY, USD, EUR', is_required: true },
  { key: 'kur', label: 'DÖVİZ KURU', type: 'number', extraction_hint: 'Kuru (sayısal)', is_required: true },
  { key: 'zeyil_konusu', label: 'ZEYİL KONUSU', type: 'text', extraction_hint: 'Zeyil nedeni', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Ek Belge No / Zeyil No. Poliçe belgelerinde null (boş) olur. Sadece Zeyil belgelerinde >0 olur.', is_required: false }
];

async function extractMissingFields(base44, existingData, fields, fileUrl, aiPrompt, zeyilTypeGroups, companies = null, policyTypes = null, pdfText = null) {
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

  const detectedCompanyId = result.detected_company_id || null;
  const detectedPolicyTypeName = result.detected_policy_type_name || null;
  delete result.detected_company_id;
  delete result.detected_policy_type_name;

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

  for (const key of Object.keys(result)) {
    const v = result[key];
    if (typeof v !== 'string') continue;
    if (v.trim().toLowerCase() === 'null') { result[key] = null; continue; }
    result[key] = decodeHtmlEntities(v);
  }

  return { extracted_data: { ...existingData, ...result }, detected_company_id: detectedCompanyId, detected_policy_type_name: detectedPolicyTypeName };
}

async function fetchPolicyDateRate(currency, rawDate) {
  const cur = String(currency || '').toUpperCase();
  const date = toIsoDate(rawDate);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  if (!['USD', 'EUR', 'GBP'].includes(cur)) return null;
  const pastDate = date && date <= today ? date : null;
  if (pastDate) {
    try {
      const res = await fetch(`https://api.frankfurter.dev/v1/${pastDate}?base=${cur}&symbols=TRY`);
      if (res.ok) {
        const json = await res.json();
        if (json.rates?.TRY > 0 && json.date) {
          return { rate: json.rates.TRY, date: json.date, requested_date: pastDate, source: 'historical' };
        }
      }
    } catch (_) {}
  }
  try {
    const latestRes = await fetch(`https://api.frankfurter.dev/v1/latest?base=${cur}&symbols=TRY`);
    if (!latestRes.ok) return null;
    const latestJson = await latestRes.json();
    if (!(latestJson.rates?.TRY > 0) || !latestJson.date) return null;
    return { rate: latestJson.rates.TRY, date: latestJson.date, requested_date: pastDate || date || today, source: 'latest' };
  } catch (_) {
    return null;
  }
}

function parseAmountSmart(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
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

function findPrimInText(text) {
  const up = String(text || '').toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ş/g, 'S').replace(/Ç/g, 'C').replace(/Ğ/g, 'G');
  const amount = '(-?(?:\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?|\\d+[.,]\\d{2}|\\d{3,}))';
  const label = '(?:TOPLAM\\s*)?BRUT\\s*PRIM(?:I|\\s*TUTARI)?(?:\\s*\\((?:TL|TRY)\\))?';
  const payment = up.match(new RegExp('(TAHSIL[ \\t]+EDILECEK|IADE[ \\t]+EDILECEK|IADE[ \\t]+EDILEN)[ \\t]+(?:BRUT[ \\t]+)?(?:PRIM|TUTAR)[ \\t:]*' + amount));
  if (payment) {
    const value = parseAmountSmart(payment[2]);
    if (value != null) return payment[1].startsWith('IADE') ? -Math.abs(value) : value;
  }
  const allianz = up.match(/GARANTI\s*FONU[ \t]+TRAFIK\s*FONU[ \t]+ODENECEK\s*PRIM[^\n]*\n([^\n]+)/);
  if (allianz) {
    const values = [...allianz[1].matchAll(new RegExp(amount + '[ \\t]*(?:TL|TRY)', 'g'))];
    if (values.length === 3) return parseAmountSmart(values[2][1]);
  }
  for (const pattern of [
    new RegExp('ZEYIL[ \\t]*PRIM[ \\t]+\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}[ \\t]+' + amount),
    new RegExp('ZEYIL\\s*POLICE\\s*PRIMI[^0-9\\-]{0,20}' + amount),
    new RegExp('POLICE\\s*TOPLAM\\s*PRIM\\s*BILGI(?:SI|LERI)[\\s\\S]{0,160}?\\bTOPLAM[ \\t:]*' + amount),
    new RegExp('IPTAL[ \\t]+PRIMI[ \\t:]*' + amount),
    new RegExp('ODENECEK[ \\t]+TUTAR[ \\t:]*' + amount),
    new RegExp('PRIM\\s*BILGILERI[^\\n]*\\n[^\\n]{0,220}ODENECEK[ \\t:]*' + amount),
    // Bazı şirketler (ör. Ankara Sigorta Kasko) brüt primi yalnızca "ÖDENECEK : 12.065,58" satırında yazar
    new RegExp('ODENECEK[ \\t]*(?:\\([^)\\n]{0,12}\\))?[ \\t:]*' + amount),
    new RegExp('TOPLAM\\s*BRUT\\s*PRIM[^0-9\\-]{0,20}' + amount),
    new RegExp(label + '[^0-9\\-]{0,20}' + amount),
    new RegExp(amount + '[^0-9A-Z]{0,10}' + label),
    // DASK: "Poliçe Primi : 5.957,70" — lookbehind'suz basit pattern
    new RegExp('POLICE\\s*PRIMI\\s*:?[^0-9\\-]{0,20}' + amount),
    // Net katkı primi brüt prim değildir; yalnızca açık brüt etiketi kullanılır.
    new RegExp('BRUT\\s*KATKI\\s*PRIMI(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp(amount + '[^0-9A-Z]{0,10}BRUT\\s*KATKI\\s*PRIMI'),
    new RegExp('ODENECEK\\s*PRIM(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp('TOPLAM\\s*PRIM(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp('GENEL\\s*TOPLAM(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    new RegExp('ZEYIL\\s*POLICE\\s*PRIMI(?:\\s*\\((?:TL|TRY)\\))?[^0-9\\-]{0,20}' + amount),
    // Teminat limitini prim sayan, TOPLAM öncesindeki rastgele tutar eşleşmesi kaldırıldı.
    new RegExp('SIGORTA\\s*PRIMI\\s*:?[^0-9\\-]{0,20}' + amount),
    new RegExp('PRIM\\s*TUTARI\\s*:?[^0-9\\-]{0,20}' + amount),
    new RegExp('SIGORTA\\s*UCRETI[^0-9\\-]{0,20}' + amount),
    new RegExp('GROSS\\s*PREMIUM(?:\\s*\\([A-Z]{3}\\))?[ \\t:]*' + amount),
    new RegExp('TARIFE[^\\n]{0,45}?\\bPRIM[ \\t]*:[ \\t]*' + amount),
    new RegExp('(?:^|\\n)[ \\t]*PRIM[ \\t]*:[ \\t]*' + amount + '[ \\t]*(?:TL|TRY|EUR|USD|GBP)\\b'),
    new RegExp('ODEME\\s*PLANI[\\s\\S]{0,120}?PESIN(?:AT)?[ \\t]+\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}[ \\t]+' + amount),
    new RegExp('ODEME\\s*TIPI[ \\t]+ODEME\\s*PLANI[ \\t]+TOPLAM\\s*PRIM(?:\\s*\\((?:TL|TRY)\\))?[\\s\\S]{0,80}?' + amount),
    new RegExp('TOPLAM\\s*NET\\s*PRIM[ \\t:]*' + amount),
  ]) {
    const m = up.match(pattern);
    if (m) {
      const v = parseAmountSmart(m[1]);
      if (v != null) return v;
    }
  }
  // Taksit tablosu olup toplam satırı yazmayan belgeler (örn: Neova Bilgilendirme Metni — tek çekim Peşinat dahil):
  const taksitBlock = up.match(/TAKSITLER[ \t]+ODEME[ \t]+TARIHI[ \t]+ODEME[ \t]+MIKTARI[\s\S]{0,600}/);
  if (taksitBlock) {
    const rows = [...taksitBlock[0].matchAll(/(?:PESINAT|\d+\.[ \t]*TAKSIT)[ \t]+\d{1,2}[./-]\d{1,2}[./-]\d{4}[ \t]+(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}))/g)];
    if (rows.length >= 1) {
      const sum = rows.reduce((acc, m) => acc + (parseAmountSmart(m[1]) || 0), 0);
      if (sum > 0) return Math.round(sum * 100) / 100;
    }
  }
  return null;
}

async function detectCompanyAndType(base44, fileUrl, companies, policyTypes) {
  const companiesList = companies.map(c => `[ID:${c.id}] ${c.name}`).join('\n');
  const typesList = [...new Set(policyTypes.map(pt => pt.name))].join('\n');
  const prompt = `PDF içeriğinden şirketi ve poliçe türünü tespit et.\n\nŞirketler:\n${companiesList}\n\nPoliçe Türleri:\n${typesList}`;
  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt, file_urls: [fileUrl], model: 'gemini_3_flash',
    response_json_schema: { type: 'object', properties: { company_id: { type: 'string' }, policy_type_name: { type: 'string' }, document_title: { type: 'string' } } }
  });
  const company = companies.find(c => c.id === result.company_id) || null;
  const policyType = policyTypes.find(pt => normalizeText(pt.name) === normalizeText(result.policy_type_name)) || null;
  return { company, policyType, document_title: result.document_title };
}

function determineZeyilType(extractedData, zeyilTypeGroups = {}) {
  const zeyilRaw = extractedData.police_zeyil_adi || '';
  const zeyilNorm = normalizeText(zeyilRaw);
  const isPolice = isDefinitelyPolice(zeyilNorm);
  const document_type = isPolice ? 'Poliçe' : (zeyilRaw ? 'Zeyil' : null);
  let zeyil_type = null;
  if (document_type === 'Zeyil') {
    let mappedType = null;
    for (const [mainType, data] of Object.entries(zeyilTypeGroups || {})) {
      if (normalizeText(mainType) === zeyilNorm) { mappedType = mainType; break; }
      if (data && typeof data === 'object') {
        const canonicalNames = Array.isArray(data) ? data : (data.canonical_names || {});
        if (Array.isArray(canonicalNames)) {
          const matchedAlias = canonicalNames.find((alias) => normalizeText(alias) === zeyilNorm);
          if (matchedAlias) { mappedType = mainType; break; }
        } else if (typeof canonicalNames === 'object') {
          const allAliases = Object.values(canonicalNames).flat().filter(Boolean);
          const matchedAlias = allAliases.find((alias) => normalizeText(String(alias)) === zeyilNorm);
          if (matchedAlias) { mappedType = mainType; break; }
        }
      }
    }
    const primFieldKeys = ['brüt_prim', 'brut_prim', 'prim', 'prim_tutarı', 'prim_tutari', 'net_prim', 'zeyil_prim', 'zeyil_poliçe_primi', 'zeyil_police_primi', 'toplam_prim'];
    let totalPrimVal = null;
    for (const k of primFieldKeys) {
      const v = extractedData[k];
      if (v != null && v !== '' && v !== 'NULL') {
        const parsed = parseFloat(String(v).replace(/,/g, '.').replace(/[^0-9.\-]/g, ''));
        if (!isNaN(parsed)) { totalPrimVal = parsed; break; }
      }
    }
    // Bilinmeyen prim sıfır değildir; yalnızca belgede bulunan tutar sınıflanır.
    zeyil_type = totalPrimVal === null ? null : totalPrimVal === 0 ? 'zero' : totalPrimVal < 0 ? 'minus' : 'plus';
  }
  return { document_type, zeyil_type };
}

const foldTr = (s) => String(s || '').toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U');

const TYPE_ALIASES = {
  TRF: 'TRAFIK', TRAFIK: 'TRAFIK', KASKO: 'KASKO', KSK: 'KASKO', DASK: 'DASK', KONUT: 'KONUT',
  ESYA: 'KONUT', MUHTEVIYAT: 'KONUT',
  YESILKART: 'YESILK', YESILK: 'YESILK',
  ISY: 'ISYERI', ISYERI: 'ISYERI', FK: 'FK', ZKFK: 'FK', IMM: 'IMM', HAYAT: 'HAYAT',
  NAKLIYAT: 'NAKLIYAT', NAKLIYE: 'NAKLIYAT', TARSIM: 'TARSIM', OSS: 'OSS', TSS: 'TSAGLIK', YSS: 'YSAGLIK',
  SORUMLULUK: 'SORUMLULUK', SEYAHAT: 'SSAGLIK', SYHT: 'SSAGLIK', PATIM: 'PATIM',
};

// Belge başlığındaki ifadelere göre kesin ana tür eşleşmeleri (LLM tahminini geçersiz kılar)
const KEYWORD_TYPE_RULES = [
  // Anadolu Sigorta "PATİM GÜVENDE" ürünü kendi türüdür; gövdedeki "üçüncü şahıs mali sorumluluk"
  // ifadesi yüzünden SORUMLULUK'a düşmemesi için en önce kontrol edilir.
  { require: /PATIM\s*GUVENDE|PAT\s*IMGU/, typeNames: ['PATİM'] },
  { require: /(SEYAHAT|SEYEHAT|YURTDISI|YURT DISI|\bSYHT\b)/, typeNames: ['S.SAĞLIK'] },
  { require: /YABANCI\s*SAGLIK|YABANCILAR\s*ICIN\s*OZEL\s*SAGLIK|\bYSS\b/, typeNames: ['Y.SAĞLIK'] },
  { require: /MUHTEVIYAT\s*\/?\s*ESYA|ESYA\s*PAKET/, typeNames: ['KONUT'] },
  { require: /TAMAMLAYICI\s*SAGLIK|\bTSS\b/, typeNames: ['T.SAĞLIK'] },
  { require: /ZORUNLU\s*DEPREM/, typeNames: ['DASK'] },
  { require: /IHTIYARI\s*MALI\s*SORUMLULUK/, typeNames: ['İMM'] },
  { require: /FERDI\s*KAZA|\bZKFK\b/, typeNames: ['FK'] },
  { require: /MARINE\s*CARGO|\bEMTEA\b|\bEMTIA\b/, typeNames: ['NAKLİYAT'] },
  { require: /TIBBI\s*KOTU\s*UYGULAMA|TEHLIKELI\s*MADDE|MESLEKI\s*SORUMLULUK|UCUNCU\s*SAHIS\s*MALI\s*SORUMLULUK/, typeNames: ['SORUMLULUK'] },
  { require: /KARAYOLLARI\s*MOTORLU\s*ARACLAR\s*ZORUNLU\s*MALI\s*SORUMLULUK|ZORUNLU\s*MALI\s*SORUMLULUK\s*SIGORTASI\s*ARAC/, typeNames: ['TRAFİK'] },
];

function matchTypeByKeyword(text, policyTypes) {
  const t = foldTr(text);
  for (const rule of KEYWORD_TYPE_RULES) {
    if (!rule.require.test(t) || (rule.also && !rule.also.test(t))) continue;
    const found = (policyTypes || []).find(pt => rule.typeNames.some(n => normalizeText(pt.name) === normalizeText(n)));
    if (found) return found;
  }
  return null;
}

function matchCompanyByName(fileName, companies) {
  const f = foldTr(fileName);
  const fileTokens = f.split(/[^A-Z0-9]+/).filter(Boolean);
  const named = (companies || []).filter(c => c.name).slice()
    .sort((a, b) => foldTr(b.name).length - foldTr(a.name).length);
  const full = named.find(c => {
    const cn = foldTr(c.name).replace(/\bA\.?\s*S\.?$/i, '').trim();
    return cn.length >= 4 && new RegExp(`(?<![A-Z0-9])${cn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Z0-9])`).test(f);
  });
  if (full) return full;
  // Tam kelime (token) eşleşmesi — sondan başa tara ki sigortalı adındaki kelimeler ("KANAT"→"ANA" vb.) karışmasın
  const byFirstLen = named.slice().sort((a, b) => {
    const fa = foldTr(a.name).split(/[^A-Z0-9]+/)[0] || '';
    const fb = foldTr(b.name).split(/[^A-Z0-9]+/)[0] || '';
    return fb.length - fa.length;
  });
  for (let i = fileTokens.length - 1; i >= 0; i--) {
    const tok = fileTokens[i];
    if (tok.length < 3) continue;
    const exact = byFirstLen.find(c => (foldTr(c.name).split(/[^A-Z0-9]+/)[0] || '') === tok);
    if (exact) return exact;
  }
  const shortTokens = fileTokens.filter(t => /^[A-Z]{2,}$/.test(t) && !TYPE_ALIASES[t]);
  for (let i = shortTokens.length - 1; i >= 0; i--) {
    const tok = shortTokens[i];
    const hits = named.filter(c => (foldTr(c.name).split(/[^A-Z0-9]+/)[0] || '').startsWith(tok));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

function matchCompanyInText(text, companies) {
  // "ÖNCEKİ POLİÇE ŞİRKET ADI : ANKARA..." / "ÖNCEKİ ŞİRK.NO : 096 KORU..." ifadeleri önceki sigortacıyı gösterir;
  // mevcut poliçenin şirketi olarak seçilmemesi için şirket aramasından çıkarılır.
  const fullUp = foldTr(text).replace(/(?:ONCEKI|ESKI|\bO\.)\s*(?:POLICE\s+)?SIRK[^\n]*/g, '');
  const up = fullUp.slice(0, 12000);
  const label = up.match(/(?<!ONCEKI\s+POLICE\s+)SIGORTA(?:CI(?:NIN)?|\s*SIRKETI(?:NIN)?)\s*(?:UNVANI|UNVAN|ADI)?\s*:?\s*([^\n]{3,80})/);
  if (label) {
    const byLabel = matchCompanyByName(label[1], companies);
    if (byLabel) return byLabel;
  }
  // Sompo İngilizce/Vize seyahat poliçelerinde şirket adı yazmaz, acente no 415753 ve çağrı merkezi numarası sabittir.
  if (/\bACENTE\s*NO\s*:?\s*415753\b/.test(fullUp) || /850[\s-]*251[\s-]*80[\s-]*11/.test(fullUp)) {
    const sompo = (companies || []).find(c => foldTr(c.name).includes('SOMPO'));
    if (sompo) return sompo;
  }
  // Doğa Sigorta acente kodu 802067 sabittir (logonun görsel olduğu Eşya Paket vb. poliçeler).
  if (/\bACENTE\s*KODU[^\n]{0,30}\b802067\b/.test(fullUp)) {
    const doga = (companies || []).find(c => foldTr(c.name).includes('DOGA'));
    if (doga) return doga;
  }
  // Referans Sigorta acente kodu 5-3-0316074 / 0316074 sabittir (logonun görsel olduğu trafik poliçeleri).
  if (/\bACENTE\s*KODU[^\n]{0,30}\b(?:5-3-)?0316074\b/.test(fullUp)) {
    const ref = (companies || []).find(c => foldTr(c.name).includes('REFERANS'));
    if (ref) return ref;
  }
  // Koru Sigorta İngilizce nakliyat poliçelerinde şirket adı görseldir; çağrı hattı 0850 340 34 34 / Agency No 016148 sabittir.
  if (/0850[\s-]*340[\s-]*34[\s-]*34/.test(fullUp) || /\bAGENCY\s*NO\b[\s\S]{0,80}?\b016148\b/.test(fullUp)) {
    const koru = (companies || []).find(c => foldTr(c.name).includes('KORU'));
    if (koru) return koru;
  }
  // Zurich Sigorta belgelerinde şirket unvanı son sayfada, önceki sigorta şirketi ilk sayfada yer alır.
  if (/ZURICH\s*SIGORTA\s*A\.?\s*S\.?\s*ACENTESI/.test(fullUp) || /\bSERI\s*NO\s*:\s*K50_\d+/.test(fullUp)) {
    const zurich = (companies || []).find(c => foldTr(c.name).includes('ZURICH'));
    if (zurich) return zurich;
  }
  // Logosu görsel olan belgelerde şirketin kendi alan adı güvenilir bir ipucudur.
  const domainMatches = (companies || []).filter(c => {
    const first = foldTr(c.name).split(/[^A-Z0-9]+/)[0];
    return first?.length >= 3 && new RegExp('(?:WWW\\.|@)' + first + '(?:SIGORTA)?\\.COM\\.TR\\b').test(foldTr(text));
  });
  if (domainMatches.length === 1) return domainMatches[0];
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

const stripFold = (s) => foldTr(s).replace(/[^A-Z0-9]/g, '');

// Belgenin başlığını bulur: teminat/açıklama/teşekkür/beyan paragraflarını ve tablo alt başlıklarını başlık saymaz.
const CLAUSE_DESC_RE = /(İŞBU|ISBU|İSTİNADEN|ISTINADEN|BEYANINA|TARAFINDAN|GENEL\s*ŞART|GENEL\s*SART|YUKARIDA|AŞAĞIDA|ASAGIDA|TERC[İI]H|TE[ŞS\s]*EKK[ÜU\s]*R|EDER[İI]Z|DE[ĞG\s]*ERL[İI]|OKUDUM|ANLADIM|SAYFALARINI|TESL[İI]M\s*ALDIM|L[İI]M[İI]TLER[İI]\s*ÇERÇEVES[İI]NDE|L[İI]M[İI]TLER[İI]\s*CERCEVES[İI]NDE|2918\s*SAYILI|SÖZLEŞMES[İI]N[İI]N\s*TARAFLARI|SOZLESMESININ\s*TARAFLARI|MOTORLU\s*ARACIN\s*[İI]ŞLET[İI]LMES[İI]|MOTORLU\s*ARACIN\s*ISLETILMESI|[ÜU]Ç[ÜU]NC[ÜU]\s*ŞAHIS|UCUNCU\s*SAHIS|S[İI]GORTALI\s*\/\s*POL[İI]ÇE\s*B[İI]LG[İI]LER[İI]|SIGORTALI\s*\/\s*POLICE\s*BILGILERI|ESAS\s*ALINACAKTIR|SINIRLIDIR|AKSESUARLAR|S[İI]GORTANIN\s*KAPSAMI|SIGORTANIN\s*KAPSAMI|B[İI]LG[İI]LEND[İI]RME\s*METN[İI]|BILGILENDIRME\s*METNI|\(\d{4}-\d{4}\)|1\s*N[ÜU]SHA\s*OLARAK|^(?:POL[İI]ÇE|ZEY[İI]L|ZEY[İI]LNAME)$)/i;
const TITLE_END_RE = /(?:POLICESI|SERTIFIKASI|SIGORTASI|ZEYLNAMESI|ZEYILNAMESI|ZEYL TEKLIFI|ZEYIL TEKLIFI|INSURANCE POLICY|EK BELGESI|EKBELGESI|POLICE)(?:\s*"[^"]+")?/;
const TITLE_BAD_RE = /ISBU|ISTINADEN|BEYANINA|TARAFINDAN|ADRES|ACENTE|URUN KODU|POLICE NO|POLICENIZ|POLICEMIZ|TERCIH|TESEKKUR|EDERIZ|DEGERLI|KITAPCIG|UNVAN|VERG|OKUDUM|ANLADIM|SAYFALARINI|TESLIM|LIMITLERI|CERCEVESINDE|GENEL SART|2918|SOZLESME|ISLETILMESI|UCUNCU|BILGILERI|ESAS ALINACAKTIR|SINIRLIDIR|AKSESUAR|KAPSAMI|DUZENLENMISTIR|IPTAL EDILMISTIR|LUTFEN|1 NUSHA|\(\d{4}-\d{4}\)|\d{7,}/;

function fixBrokenTurkishWords(str) {
  let s = String(str || '');
  // Yalnızca izole (tek harfli) Türkçe karakterleri birleştirir; normal iki kelimeyi ("EMİNE ÇELİK") asla birleştirmez.
  for (let pass = 0; pass < 4; pass++) {
    s = s
      // Tek harflere bölünmüş kelimeler ("E Ğİ T İ M" → "EĞİTİM")
      .replace(/(?<![A-ZÇĞİÖŞÜ])([A-ZÇĞİÖŞÜ])((?:[ \t]+[A-ZÇĞİÖŞÜ]{1,2}){1,})(?![A-ZÇĞİÖŞÜ])/g, (m) => {
        const merged = m.split(/[ \t]+/).join('');
        if (merged.length < 4 || !/[ĞİÖŞÜÇ]/.test(merged)) return m;
        return merged;
      })
      // İki kelimenin arasındaki tek harfli Türkçe ünsüz (Ç/Ş) ünlüyle başlayan ikinci kelimenin baş harfidir ("RABİA Ç OBANOĞLU" → "RABİA ÇOBANOĞLU")
      .replace(/([A-ZÇĞİÖŞÜ]{2,}[AEIİOÖUÜ])[ \t]+([ÇŞ])[ \t]+([AEIİOÖUÜ][A-ZÇĞİÖŞÜ]{2,})/g, '$1 $2$3')
      .replace(/([A-ZÇĞİÖŞÜ]{3,})[ \t]+([ÇŞ])(?=[AEIİOÖUÜ][A-ZÇĞİÖŞÜ]{2,})/g, '$1 $2')
      .replace(/([A-ZÇĞİÖŞÜ]+)[ \t]+([ÇĞİÖŞÜ])[ \t]+([A-ZÇĞİÖŞÜ]{1,3})(?=[ \t]|$|\n|[.,;)"'/])/g, '$1$2$3')
      .replace(/([A-ZÇĞİÖŞÜ]+)[ \t]+([ĞİÖÜ])(?=[ \t]|$|\n|[.,;)"'/])/g, '$1$2')
      .replace(/([A-ZÇĞİÖŞÜ]+)[ \t]+([ÇŞ])(?![ \t]+[AEIİOÖUÜ][A-ZÇĞİÖŞÜ])(?=[ \t]|$|\n|[.,;)"'/])/g, '$1$2')
      .replace(/(?:^|(?<=[ \t\n("'/]))([ÇĞİÖŞÜ])[ \t]+([A-ZÇĞİÖŞÜ]+)/g, '$1$2')
      // Küçük harfli bölünmüş Türkçe kelimeler ("Poli ç e", "D ü zenleme", "S ü resi", "g ü n")
      .replace(/([A-Za-zÇĞİÖŞÜçğıöşü]+)[ \t]+([çğıöşü]+)[ \t]+([a-zçğıöşü]{1,4})(?=[ \t]|$|\n|[.,;:)"'/])/g, '$1$2$3')
      .replace(/([A-Za-zÇĞİÖŞÜçğıöşü]+)[ \t]+([çğıöşü])(?=[ \t]|$|\n|[.,;:)"'/])/g, '$1$2')
      .replace(/\bARA[ÇC]\s+LAR\b/g, 'ARAÇLAR')
      .replace(/POL\s*[İI]\s*[ÇC]\s*ES\s*[İI]/g, 'POLİÇESİ')
      .replace(/GEN\s*[İI]\s*[ŞS]\s*LET\s*[İI]\s*LM\s*[İI]\s*[ŞS]/g, 'GENİŞLETİLMİŞ')
      .replace(/B\s*[İI]\s*RLE\s*[ŞS]\s*[İI]\s*K/g, 'BİRLEŞİK')
      .replace(/YE\s*[ŞS]\s*[İI]\s*L/g, 'YEŞİL')
      .replace(/TA\s*[ŞS]\s*IMACILI\s*[ĞG]\s*I/g, 'TAŞIMACILIĞI');
  }
  return s;
}

function findDocumentTitle(text) {
  const clean = fixBrokenTurkishWords(String(text || '')).replace(/\b[A-Fa-f0-9]{16,}\b/g, '')
    .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  if (clean.length === 0) return null;
  // 1) İlk 220 satırda gerçek poliçe/zeyil başlığı (kapak broşürlerini ve genel şart cümlelerini atlar)
  const lines = clean.slice(0, 220);
  const isTitleCaseHeading = (s) => {
    const words = s.replace(/\([^)]*\)/g, '').trim().split(/\s+/).filter(Boolean);
    return words.length >= 2 && words.length <= 10 && !/[.,;!?]/.test(s) &&
      words.every(w => /^[A-ZÇĞİÖŞÜ0-9]/.test(w));
  };
  const idx = lines.findIndex((l, lineIdx) =>
    l.length >= 12 && l.length <= 140 &&
    (!/[a-zçğıöşü]{4,}/.test(l.replace(/\([^)]*\)/g, '')) || (lineIdx < 5 && isTitleCaseHeading(l))) &&
    /(SIGORTA|KASKO|TRAFIK|DEPREM|YESILKART|YESIL KART|YUVAM|ZEYLNAMESI|ZEYILNAMESI|INSURANCE POLICY)/.test(foldTr(l)) &&
    TITLE_END_RE.test(foldTr(l)) &&
    !TITLE_BAD_RE.test(foldTr(l)));
  if (idx >= 0) {
    const prev1 = lines[idx - 1] || '';
    const prev2 = lines[idx - 2] || '';
    const prev3 = lines[idx - 3] || '';
    const isTitlePrefix = (s) => s && !/[a-zçğıöşü]/.test(s) && !TITLE_BAD_RE.test(foldTr(s)) &&
      /KARAYOL|ZORUNLU\s*MALI|ARA[CÇ]LAR|SORUMLULUK|GENISLETILMIS|KARA\s*ARA[CÇ]LARI|FERDI\s*KAZA/.test(foldTr(s)) && s.length < 130;
    let prefix = '';
    if (isTitlePrefix(prev1)) {
      const p2 = isTitlePrefix(prev2) ? (isTitlePrefix(prev3) ? prev3 + ' ' : '') + prev2 + ' ' : '';
      prefix = p2 + prev1 + ' ';
    }
    let result = (prefix + lines[idx])
      .replace(/\s*\/\s*B[İI]LG[İI]LEND[İI]RME\s*METN[İI]/i, '')
      .replace(/(?<!ANA)\s+POL[İI]ÇE$/i, '')
      .replace(/\s+\d{1,3}(?:\.\d{3})+,\d{2}$/, '')
      .trim();
    const next1 = lines[idx + 1] || '';
    if (next1 && !/[a-zçğıöşü]/.test(next1) && !TITLE_BAD_RE.test(foldTr(next1)) && /(EK\s*BELGESI|ZEYILNAMESI|ZEYLNAMESI|FESIH\s*ZEYILI)$/.test(foldTr(next1))) {
      result = (result + ' ' + next1).trim();
    }
    return result;
  }
  // 2) Metnin başında başlık ekiyle biten büyük harfli blok
  const headRaw = clean.join(' ').slice(0, 500).replace(/^[\d.,]+\s*(?:TL|TRY|₺|EUR|USD|GBP)?\s+/i, '');
  const m = headRaw.match(/^([A-ZÇĞİÖŞÜ0-9\s\-/()."]{12,150}?(?:ZEYİLNAMESİ|ZEYILNAMESI|ZEYLNAMESİ|ZEYLNAMESI|ZEYİLNAME|ZEYILNAME|POLİÇESİ|POLICESI|SİGORTASI|SIGORTASI|TEMİNATI|TEMINATI)(?:\s*"[^"]+")?)(?=\s|$)/);
  if (m && !TITLE_BAD_RE.test(foldTr(m[1]))) return m[1].replace(/\s{2,}/g, ' ').trim();
  return null;
}

function matchTypeByName(fileName, description, policyTypes) {
  // Yurtdışı seyahat sağlık belgeleri T.SAĞLIK değil S.SAĞLIK olarak sınıflanır
  const byKeyword = matchTypeByKeyword(`${fileName || ''} ${description || ''}`, policyTypes);
  if (byKeyword) return byKeyword;
  const byFold = new Map();
  const byStripped = new Map();
  for (const pt of policyTypes || []) {
    if (!pt.name) continue;
    const f = foldTr(pt.name);
    if (!byFold.has(f)) byFold.set(f, pt);
    const s = stripFold(pt.name);
    if (s.length >= 3 && !byStripped.has(s)) byStripped.set(s, pt);
  }
  const fileToks = foldTr(fileName).split(/[^A-Z0-9]+/).filter(Boolean);
  for (let i = fileToks.length - 1; i >= 0; i--) {
    const rawTok = fileToks[i];
    const alias = TYPE_ALIASES[rawTok];
    if (alias) {
      const byAlias = byFold.get(alias) || byStripped.get(stripFold(alias));
      if (byAlias) return byAlias;
    }
    if (rawTok.length >= 4 && byFold.has(rawTok)) return byFold.get(rawTok);
    const tok = stripFold(rawTok);
    if (tok.length >= 4 && byStripped.has(tok)) return byStripped.get(tok);
  }
  // Açıklamada tür adı geçiyorsa (noktalama farkı gözetmeden) eşleştir: "YEŞİLKART SİGORTA POLİÇESİ" → YEŞİL.K
  const d = stripFold(description);
  if (d.length >= 4) {
    const hits = [...byStripped.entries()].filter(([n]) => n.length >= 4 && d.includes(n));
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

const NON_INSURED_NAME_VALUE_RE = /^(?:ADRES|S[İI]GORTA(?![ \t]+ARAC)|S[İI]GORTA[ \t]+ETT[İI]REN|POL[İI][ÇC]E|B[İI]LG[İI]LER[İI]|TCKN|VKN|D[ÜU]ZENLEME|AD[ \t]+SOYAD|OLAN[ \t]+ARACI)\b/i;

function stripNonInsuredNameLines(rawText) {
  return String(rawText || '')
    .replace(/(?:D[ÜUüu]zenleyen|Tanzim[ \t]+Eden)[^\n]*?(?:Personel|Pers\.?|Kullan[ıiİI]c[ıiİI])?[^\n:]*?Ad[ıiİI]?(?:[ \t/]+Soyad[ıiİI]?)?[ \t]*:?[ \t]*[^\n]+/gi, '')
    .replace(/[ \t]*(?:TEK\.?[ \t]*PERS?\.?|PERS\.?|TEKN[İI]K[ \t]+PERSONEL)[ \t.]*AD[İIıi]?(?:[ \t/]+SOYAD[İIıi]?)?[ \t]*:?[ \t]*[^\n]+/gi, '')
    .replace(/Acente[ \t]+(?:Ad[ıiİI]?[ \t]*\/?[ \t]*)?[ÜUüu]nvan[ıiİI]?[ \t]*:?[ \t]*[^\n]+/gi, '')
    .replace(/S[ıiİI]gorta[ \t]+[ŞS][ıiİI]rket[ıiİI][ \t]+[ÜUüu]nvan[ıiİI]?[ \t]*:?[ \t]*[^\n]+/gi, '');
}

function sigortaliNameBlock(text) {
  // Belgede ayrı bir "SİGORTALI BİLGİLERİ" bölümü varsa ad YALNIZCA o bölümden okunur.
  // SİGORTA ETTİREN ile SİGORTALI farklı kişi/kurum olabilir; esas olan SİGORTALI bölümüdür.
  const src = String(text || '');
  const m = src.match(/(?:^|\n)[ \t]*(?:S[İI]GORTALI)[ \t]+B[İI]LG[İI]LER[İI]?/i);
  if (!m) return null;
  const tail = src.slice(m.index);
  const afterHeader = tail.slice(m[0].length);
  const cut = afterHeader.search(/(?:^|\n)[ \t]*(?:S[İI]GORTALI[ \t]+YER|S[İI]GORTACI|S[İI]GORTA[ \t]+ETT|TEM[İI]NAT|PR[İI]M|[ÖO]ZEL[ \t]+[ŞS]ART|[İI]ND[İI]R[İI]M|B[İI]LG[İI]LEND)/i);
  const block = cut > 0 ? tail.slice(0, m[0].length + cut) : tail.slice(0, 800);
  return block.length > m[0].length ? block : null;
}

function regexInsuredName(text, fileName, companies, policyTypes) {
  // Etiketli tam ad, dosya adından türetilen kısaltmadan önce gelir.
  // "TEK.PER.ADI SOYADI" / "Düzenleyen (Teknik) Personel Ad(ı) Soyad(ı)" / "Acente Ad/Ünvan" sigortalı sayılmaz.
  const fullForName = stripNonInsuredNameLines(text);
  const cleanedForName = sigortaliNameBlock(fullForName) || fullForName;
  const labeled = grab(cleanedForName, [
    /(?:INSURED[ \t]*\/[ \t]*)?(?:Kat[ıiİI]l[ıiİI]mc[ıiİI]|S[ıiİI]gortal[ıiİI]|S[ıiİI]gorta[ \t]+Ett[ıiİI]ren)[ \t]+Ad[ıiİI]?(?:[ \t]*\/?[ \t]*Soyad[ıiİI]?)?(?:[ \t]*\/[ \t]*(?:[ÜUüu]nvan[ıiİI]?|UNV\.?))?(?:[ \t]*:[ \t]*|[ \t]{1,})([^\n]+)/i,
    /(?:INSURED[ \t]*\/[ \t]*)?(?:Kat[ıiİI]l[ıiİI]mc[ıiİI]|S[ıiİI]gortal[ıiİI]|S[ıiİI]gorta[ \t]+Ett[ıiİI]ren)[ \t]*:[ \t]*([^\n]+)/i,
    /(?<![A-Za-z.])[ \t]*Ad[ \t]*[ıiİI]?[ \t]*\/?[ \t]*Soyad[ \t]*[ıiİI]?[ \t]*(?:\/[ \t]*[ÜUüu]nvan[ \t]*[ıiİI]?)?[ \t]*:[ \t]*([^\n]+)/i,
    /(?<![A-Za-z.])[ \t]*Ad[ \t]*[ıiİI]?[ \t]+Soyad[ \t]*[ıiİI]?[ \t]*\/[ \t]*[ÜUüu]nvan[ \t]*[ıiİI]?[ \t]*:?[ \t]+([^\n]+)/i,
    /(?<![A-Za-z.])[ \t]*Ad[ıiİI][ \t]*\/[ \t]*[ÜUüu]nvan[ıiİI]?[ \t]*:[ \t]*([^\n]+)/i,
    /(?:Policy[ \t]+Holder[ \t]+Name|Assured's[ \t]+Name)[ \t:]+([^\n]+)/i,
  ]);
  if (labeled) {
    const name = fixBrokenTurkishWords(labeled)
      .replace(/^\s*\/?\s*(?:[ÜUüu]nvan[ıiİI]?|Soyad[ıiİI]?)\s*:?\s*/i, '')
      .split(/[ \t]+(?:AD[İIıi]?[ \t]*\/[ \t]*[ÜUüu]NVAN[İIıi]?|AD[İIıi]?[ \t/]+SOYAD[İIıi]?|T\.?C\.?[ \t]*K[İI]ML[İI]K|TCKN|TCK|VKN|TC K[İI]ML[İI]K|ADRES[İI]?|VERG[İI]|M[ÜU][ŞS]TER[İI]|D[ÜU]ZENLEME|[ÖO]NCEK[İI]|S[İI]GORTA[ \t]+ETT[İI]REN|TELEFON|GSM|E-POSTA|[ÖO]DENECEK|TRAF[İI]K[ \t]+FONU|GARANT[İI][ \t]+FONU|NET[ \t]+PR[İI]M|BR[ÜU]T[ \t]+PR[İI]M|TOPLAM[ \t]+PR[İI]M|G[İI]DER[ \t]+VERG[İI]S[İI]|TUTAR[I]?)(?:[ \t/:]|$)/i)[0]
      .replace(/[ \t]+-?\d[\d.,]*[ \t]*(?:TL|TRY|USD|EUR|GBP|₺|€|\$).*$/i, '')
      .trim()
      .replace(/^:\s*/, '');
    const isOwnAgencyName = /^TSY[ \t]+S[İI]GORTA\b/i.test(name) && !/\bTSY\b/.test(foldTr(fileName));
    if (name.length >= 3 && name.length <= 160 && /[A-Za-zÇĞİıÖŞÜçğöşü]/.test(name) && !NON_INSURED_NAME_VALUE_RE.test(name) && !isOwnAgencyName) return name;
  }
  const BAD = /(B[İI]LG[İI]LER|ADRES|TCK|VERG[İI]|UNVAN|ÜNVAN|S[İI]GORTA|POL[İI]Ç|TESL[İI]M|K[İI]ML[İI]K|DOĞUM|TARAF|DÜZENLEME|SÜRÜCÜNÜN|SURUCUNUN)/i;
  const clean = (v) => {
    if (!v) return null;
    const n = String(v).trim().replace(/\s{2,}/g, ' ');
    if (n.length < 5 || n.length > 60 || /\d/.test(n) || BAD.test(n) || NON_INSURED_NAME_VALUE_RE.test(n) || !/\s/.test(n)) return null;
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
  const tf = foldTr(fullForName);
  if (words.length >= 2) {
    for (let len = Math.min(3, words.length); len >= 2; len--) {
      const cand = words.slice(0, len).join(' ');
      if (tf.includes(foldTr(cand))) return cand.toLocaleUpperCase('tr-TR');
    }
  }
  const byLabel = clean(grab(fullForName, [
    /Ad\s*\/\s*Soyad\s*[:\n]\s*:?\s*([^\n:]+)/i,
    /Ad[ıi]\s*Soyad[ıi]\s*(?:\/\s*[ÜU]nvan[ıi])?\s*[:\n]\s*:?\s*([^\n:]+)/i,
    /Sigortal[ıi]\s*(?:Ad[ıi])?\s*[:\n]\s*:?\s*([^\n:]+)/i,
  ]));
  if (byLabel) return byLabel;
  return words.length >= 2 ? words.slice(0, 2).join(' ').toLocaleUpperCase('tr-TR') : null;
}

function applyCustomPatterns(text, patterns, companyId, policyTypeName) {
  const out = {};
  if (!text || !Array.isArray(patterns)) return out;
  const cleanedForName = stripNonInsuredNameLines(text);
  const relevant = patterns
    .filter(p => p.is_active !== false && p.pattern && p.field_key)
    .filter(p => !p.company_id || p.company_id === companyId)
    .filter(p => !p.policy_type_name || normalizeText(p.policy_type_name) === normalizeText(policyTypeName || ''))
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  for (const p of relevant) {
    if (!isEmptyVal(out[p.field_key])) continue;
    try {
      const sourceText = p.field_key === 'adi_soyadi' ? cleanedForName : text;
      const m = sourceText.match(new RegExp(p.pattern, p.flags || 'i'));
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

// SOMPO vb.'nde tarihler diğer rakamlarla bitişik yazılır: "21/09/202700",
// "21/09/2026415753". Sondaki \b bu durumda eşleşmeyi engeller (2027 ile 00
// arasında word boundary yok) → \b kaldırıldı, \d{4} tam 4 hane alır.
const DATE_RE = /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}/g;
const DATE_LABELS = ['TANZIM', 'DUZENLENME', 'DUZENLEME', 'BASLANGIC', 'BASLAMA', 'BITIS'];
function applyDateLabels(labels, dates) {
  const out = {};
  let bitis = null;
  labels.forEach((l, i) => {
    const iso = toIsoDate(dates[i]);
    if (!iso) return;
    if (l === 'TANZIM' || l === 'DUZENLENME' || l === 'DUZENLEME') out.tanzim_tarihi = iso;
    else if (l === 'BASLANGIC' || l === 'BASLAMA') out.baslangic_tarihi = iso;
    else if (l === 'BITIS') bitis = iso;
  });
  if (out.tanzim_tarihi && bitis && out.tanzim_tarihi > bitis) {
    out.tanzim_tarihi = bitis;
  }
  if (out.baslangic_tarihi && bitis && out.baslangic_tarihi > bitis) {
    out.baslangic_tarihi = bitis;
  }
  return out;
}
function parseHeaderRowDates(up) {
  const out = {};
  // Düzen 1: ardışık TARIHI etiketleri (Koru, Aksigorta vb.)
  const header = up.match(/((?:(?:TANZIM|DUZENLEN?ME|BASLANGIC|BASLAMA|BITIS)\s*TARIHI\s*){2,3})/);
  if (header) {
    const labels = [...header[1].matchAll(/(TANZIM|DUZENLEN?ME|BASLANGIC|BASLAMA|BITIS)/g)].map(m => m[1]);
    const after = up.slice(header.index + header[0].length, header.index + header[0].length + 250);
    const dates = after.match(DATE_RE) || [];
    if (dates.length >= labels.length) {
      Object.assign(out, applyDateLabels(labels, dates));
      if (Object.keys(out).length > 0) return out;
    }
  }
  // Etiketleri bul ve yakınlık tabanlı grupla (50 karakter içindekiler aynı grupta)
  const labelRe = new RegExp(`((?:${DATE_LABELS.join('|')})\\s*TARIHI)`, 'g');
  const allFound = [...up.matchAll(labelRe)].map(m => ({
    label: m[1].match(new RegExp(DATE_LABELS.join('|')))[0],
    index: m.index,
    end: m.index + m[1].length,
  }));
  const groups = [];
  let cur = [];
  for (const f of allFound) {
    if (cur.length === 0 || f.index - cur[cur.length - 1].end < 50) {
      cur.push(f);
    } else {
      groups.push(cur);
      cur = [f];
    }
  }
  if (cur.length > 0) groups.push(cur);
  // Düzen 3 (RAY vb.): her etiketten hemen sonra kendi tarihi gelir
  // ("BASLANGIC TARIHI 18/09/2026 ... BITIS TARIHI 18/09/2027")
  for (const group of groups) {
    if (group.length < 2) continue;
    const labels = [];
    const dates = [];
    for (const f of group) {
      const dm = up.slice(f.end, f.end + 30).match(DATE_RE);
      if (dm) { labels.push(f.label); dates.push(dm[0]); }
    }
    if (labels.length >= 2) {
      Object.assign(out, applyDateLabels(labels, dates));
      if (Object.keys(out).length > 0) return out;
    }
  }
  // Düzen 2 (SOMPO): tüm tarihler son etiketten sonra gelir
  for (const group of groups) {
    if (group.length < 2) continue;
    const after = up.slice(group[group.length - 1].end, group[group.length - 1].end + 300);
    const dates = after.match(DATE_RE) || [];
    if (dates.length >= group.length) {
      Object.assign(out, applyDateLabels(group.map(f => f.label), dates));
      if (Object.keys(out).length > 0) break;
    }
  }
  return out;
}

function parseReversedTanzim(up) {
  const m = up.match(/TANZIM\s*TARIHI\s*BITIS\s*TARIHI\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/);
  if (!m) return null;
  const a = toIsoDate(m[1]);
  const b = toIsoDate(m[2]);
  if (!a || !b) return null;
  return a < b ? a : b;
}

function parseHeaderRowPoliceNo(up) {
  // Yalnızca tanınan kolon düzenleri; müşteri/acente/vergi no poliçe sayılmaz.
  const hepiyi = up.match(/MUSTERI\s*NO\.?\s*ACENTE\s*NO\s*POLICE\s*NO[^\n]*\n\s*\d+\s+\d+\s+(\d{6,})\s+\d+/);
  const ankara = up.match(/URUN\s*KODU\s*POLICE\s*NO[^\n]*\n\s*\d+\s+(\d{6,})\s+\d+/);
  const ak = up.match(/ACENTE\s*NO\s*POLICE\s*NO[^\n]*\n\s*\d+\s+([A-Z]-\d+(?:-\d+)+)/);
  const koru = up.match(/POLICE\s*NO\s*YENILEME\s*NO\s*ZEYIL\s*NO[^\n]*\n\s*(\d{6,})\s/);
  return (hepiyi || ankara || ak || koru)?.[1] || null;
}

function parseReversedInfoRow(up) {
  const labelSeq = 'GUN\\s*BITIS\\s*TARIHI\\s*BASLAMA\\s*TARIHI\\s*TANZIM\\s*TARIHI\\s*ZEYIL\\s*NO\\s*POLICE\\s*NO\\s*ACENTE\\s*NO\\s*MUSTERI\\s*NO';
  const m1 = up.match(new RegExp(labelSeq + '\\.?\\s*(\\d{1,3})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{20,})'));
  const m2 = up.match(new RegExp('(\\d{1,3})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{2}[./]\\d{2}[./]\\d{4})\\s*(\\d{20,})\\s*' + labelSeq));
  const m = m1 || m2;
  if (!m) return {};
  const out = {
    baslangic_tarihi: toIsoDate(m[3]),
    tanzim_tarihi: toIsoDate(m[4]),
  };
  const blob = m[5];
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

function detectPremiumCurrency(text) {
  const up = foldTr(text);
  const normalize = raw => ({ TL: 'TRY', '₺': 'TRY', '€': 'EUR', '$': 'USD' }[raw] || raw);
  // Yalnızca primin para birimi: genel şartlardaki döviz örnekleri dikkate alınmaz.
  const amountCurrency = up.match(/(?:BRUT\s*PRIM|GROSS\s*PREMIUM|NET\s*PRIM|NET\s*PREMIUM|POLICE\s*PRIMI|ODENECEK\s*(?:PRIM|TUTAR)|TOPLAM\s*PRIM)[ \t]*(?:\/[ \t]*[A-Z ]+)?[ \t:]*-?\d[\d., \t]*[ \t]*(TRY|TL|USD|EUR|GBP|₺|€|\$)(?![A-Z])/);
  if (amountCurrency) return normalize(amountCurrency[1]);
  const premiumHeader = up.match(/(?:PRIM\s*BILGILERI|PREMIUM\s*(?:DETAILS|INFORMATION)|BRUT\s*PRIM|GROSS\s*PREMIUM)[^\n]{0,80}?\b(TRY|TL|USD|EUR|GBP)\b/);
  if (premiumHeader) return normalize(premiumHeader[1]);
  const labeled = up.match(/(?:PARA\s*BIRIMI|DOVIZ\s*CINSI|CURRENCY)[ \t:]*\b(TRY|TL|USD|EUR|GBP)\b/);
  if (labeled) return normalize(labeled[1]);
  const payment = up.match(/\bTARIHINDE[ \t]+-?\d[\d., \t]*[ \t]*(TRY|TL|USD|EUR|GBP)\b/);
  return payment ? normalize(payment[1]) : null;
}

function regexExtractFields(text, fileName, companies, policyTypes) {
  const out = {};
  if (!text) return out;
  const up = foldTr(text);
  const reversedRow = parseReversedInfoRow(up);
  const anadoluRow = up.match(/POLICE[ \t]+NO[ \t]+POLICE[ \t]+VADESI[^\n]*DUZENLEN?ME[ \t]+TARIHI[^\n]*\n[ \t]*(\d{6,})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]*-[ \t]*(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+\d+[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);

  const textNoPrev = text
    .replace(/DASK\s+Poli[çc]e\s*(?:No|Numaras[ıi])/gi, 'DASK_NO')
    .replace(/SBM\s+Poli[çc]e\s*(?:No|Numaras[ıi])/gi, 'SBM_NO')
    .replace(/(?:Önceki|Onceki|ONCEKI|ÖNCEKİ|Eski|ESKİ|ESKI)\s+Poli[çc]e\s*(?:No|Numaras[ıi])/gi, 'ONCEKI_NO');
  const upNoPrev = up
    .replace(/DASK\s+POLICE\s*(?:NO|NUMARASI)/g, 'DASK_NO')
    .replace(/SBM\s+POLICE\s*(?:NO|NUMARASI)/g, 'SBM_NO')
    .replace(/(?:ONCEKI|ESKI)\s+POLICE\s*(?:NO|NUMARASI)/g, 'ONCEKI_NO');
  const policeNo = grab(upNoPrev, [
    /SIGORTA[ \t]*SIRKETI[ \t]*POLICE[ \t]*NO[ \t:]*([A-Z]?-?\d[\d/\-]{5,})/,
    /(?:^|\n|[ \t])(?:POLICY[ \t]*NO[ \t]*\/[ \t]*)?(?:POLICE|SERTIFIKA)[ \t]*(?:NO[ \t]*)?(?:\/[ \t]*YENILEME[ \t]*)?(?:NO|NUMARASI|NUMARAS\s*I)[ \t:]*([A-Z]?-?\d[\d/\-]{5,})/,
    /SERT[Iİ\s]*F[Iİ\s]*KA[ \t]+NUMARAS[Iİ\s]*:[ \t]*(\d{5,})/,
  ]) || parseHeaderRowPoliceNo(upNoPrev);
  if (policeNo) out.police_no = policeNo;
  // "Poliçe/Zeyil No: 0001071010844915/2" → eğik çizgi ÖNCESİ poliçe no, SONRASI zeyil no
  const policeZeyilSplit = upNoPrev.match(/POLICE[ \t]*\/[ \t]*ZEYIL[ \t]*(?:NO|NUMARASI)[ \t:]*(\d{5,})[ \t]*\/[ \t]*(\d{1,4})(?![0-9])/);
  if (policeZeyilSplit) {
    out.police_no = policeZeyilSplit[1];
    out.zeyil_no = parseInt(policeZeyilSplit[2], 10);
  }
  // Doğa: "Poliçe / Yenileme / Zeyil / Ürün No : 206858631 / / 0 / 310"
  const slashRow = upNoPrev.match(/POLICE[ \t]*\/[ \t]*YENILEME[ \t]*\/[ \t]*ZEYIL[ \t]*\/[ \t]*URUN[ \t]*(?:NO|NUMARASI)[ \t:]*(\d{6,})[ \t]*\/[ \t]*(\d*)[ \t]*\/[ \t]*(\d{1,3})/);
  if (slashRow && isEmptyVal(out.police_no)) {
    out.police_no = slashRow[1];
  }
  // Koru nakliyat (TR & EN): "Müşteri No Acente No Kati Poliçe No..." veya "Client No Agency No Policy No Open Cover No ... Proposal Date Loading Date"
  const koruRow = up.match(/KATI[ \t]*POLICE[ \t]*NO[ \t]+ABONMAN[ \t]*POLICE[ \t]*NO[^\n]*\n(?:[^\n]*\n)?([0-9][0-9 \t]{8,})/);
  if (koruRow && isEmptyVal(out.police_no)) {
    const koruTokens = koruRow[1].trim().split(/[ \t]+/);
    if (koruTokens[2] && /^\d{6,}$/.test(koruTokens[2])) out.police_no = koruTokens[2];
  }
  const koruEngRow = up.match(/CLIENT[ \t]+NO[ \t]+AGENCY[ \t]+NO[ \t]+POLICY[ \t]+NO[^\n]*\n[ \t]*\d+[ \t]+\d+[ \t]+(\d{6,})(?:[ \t]+\d+)*[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (koruEngRow) {
    if (isEmptyVal(out.police_no)) out.police_no = koruEngRow[1];
    if (isEmptyVal(out.tanzim_tarihi)) out.tanzim_tarihi = toIsoDate(koruEngRow[2]);
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(koruEngRow[3]);
  }
  // HDI tablo başlığı: "ARACI NO POLİÇE NO BAŞLANGIÇ-BİTİŞ TARİHİ DÜZENLEME TARİHİ VE SAATİ SÜRE\n2412 2000383515211/0/0 09/11/2026-09/11/2027 09/11/2026 12:08 365"
  const hdiHeaderRow = up.match(/ARACI[ \t]+NO[ \t]+POLICE[ \t]+NO[ \t]+BASLANGIC[ \t]*-[ \t]*BITIS[ \t]+TARIHI[^\n]*\n[ \t]*\d+[ \t]+(\d{6,})(?:\/(\d+)\/(\d+))?[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]*-[ \t]*(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (hdiHeaderRow) {
    out.police_no = hdiHeaderRow[1];
    if (hdiHeaderRow[3] != null && parseInt(hdiHeaderRow[3], 10) > 0) out.zeyil_no = parseInt(hdiHeaderRow[3], 10);
    out.baslangic_tarihi = toIsoDate(hdiHeaderRow[4]);
    out.tanzim_tarihi = toIsoDate(hdiHeaderRow[6]);
  }
  // RAY Sigorta Zeyl Teklifi: belgede "POLİÇE NO" yerine "TEKLİF / YENİLEME NO : 1652882322 / 0" yazar
  if (isEmptyVal(out.police_no)) {
    const teklifYenileme = upNoPrev.match(/TEKLIF[ \t]*\/[ \t]*YENILEME[ \t]*NO[ \t:]*(\d{6,})/);
    if (teklifYenileme) out.police_no = teklifYenileme[1];
  }
  const dask = grab(up, [/DASK[ \t]*POLICE[ \t]*(?:NO|NUMARASI)[ \t:]*([\d/\-]{6,})/]) || grab(text, [/DASK\s*Poli[çc]e\s*No[^0-9]{0,20}([\d/\-]{6,})/i]);
  if (dask) out.dask_police_no = dask;

  const headerDates = parseHeaderRowDates(up);
  const coverageRow = up.match(/SIGORTA\s*BASLANGICI\s*-\s*SONU[^\n]*\n[^\n]*?(\d{2}[./-]\d{2}[./-]\d{4})\s*-\s*(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (coverageRow) headerDates.baslangic_tarihi = toIsoDate(coverageRow[1]);
  const issuedSentence = toIsoDate(grab(up, [
    /(\d{1,2}[./-]\d{1,2}[./-]\d{4})[^\n]{0,130}\bTANZIM\s+(?:VE\s+IMZA|EDIL)/,
    /(\d{1,2}[./-]\d{1,2}[./-]\d{4})[ \t]+TARIHINDE[ \t]+DUZENLENMISTIR/,
    /SISTEME[ \t]+GIRIS[ \t]+TARIHI[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
  ])) || toIsoDate(grab(text, [
    // Ankara Sigorta zeyil altbilgi zaman damgası (örn: "MzAyMDExNTc1 / 03/11/2026 10:53:50")
    /(?:^|\n)[ \t]*[A-Za-z0-9+/]{8,}={0,2}[ \t]*\/[ \t]*(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+\d{2}:\d{2}:\d{2}/,
  ]));
  const rawBasimIso = toIsoDate(grab(up, [
    /BASIM[ \t]*TARIHI[ \t]*(?:\/[ \t]*SAATI)?[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
  ]));
  const basimIso = rawBasimIso && rawBasimIso >= '2000-01-01' ? rawBasimIso : null;
  const explicitIssueDate = toIsoDate(grab(up, [
    /DUZENLEN?ME[ \t]*TAR(?:IHI|\.)[ \t]*(?:-[ \t]*YERI[ \t]*VE[ \t]*SAATI|VE[ \t]*SAATI|-[ \t]*SAATI|\/[ \t]*SAATI)?[ \t:]*(?:\d{1,2}:\d{2}(?::\d{2})?[ \t]+)?(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
    /TANZIM[ \t]*TAR(?:IHI|\.)[ \t]*(?:SAAT(?:I)?(?:[ \t]*VE[ \t]*YERI)?|\/[ \t]*SAATI)?[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
    /(?:POLICY[ \t]*APPROVAL[ \t]*DATE[ \t]*\/[ \t]*)?POLICE[ \t]*ONAY(?:[ \t]*TARIHI)?[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
  ]));
  const tanzim = out.tanzim_tarihi || explicitIssueDate || headerDates.tanzim_tarihi || issuedSentence || basimIso;
  if (tanzim) out.tanzim_tarihi = tanzim;
  const baslangic = out.baslangic_tarihi || headerDates.baslangic_tarihi
    || toIsoDate(grab(up, [
      /ZEYI?LNAMENIN[\s\S]{0,40}?BASLA(?:MA|NGIC)[ \t]*TARIHI[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
      /(?:ZEYIL[ \t]+|SIGORTA[ \t]+|POLICE[ \t]+)?BASLANGIC[ \t]*(?:VE[ \t]*|-)[ \t]*BITIS[ \t]*TARIHI[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/,
      /BASLANGIC\s*(?:TARIHI)?[^0-9]{0,30}([\d./-]{8,10})/,
      /BASLAMA\s*TARIHI[^0-9]{0,30}([\d./-]{8,10})/,
    ]))
    || toIsoDate(grab(text, [/Ba[şs]lang[ıi][çc]\s*(?:Tarihi)?[^0-9]{0,30}([\d./-]{8,10})/i]));
  if (baslangic) out.baslangic_tarihi = baslangic;
  if (anadoluRow) {
    out.police_no = anadoluRow[1];
    out.baslangic_tarihi = toIsoDate(anadoluRow[2]);
    out.tanzim_tarihi = toIsoDate(anadoluRow[4]);
  }
  // Anadolu başlık tablosu (FK/KASKO/TSS Poliçe ve Ekleri): etiket satırı 1-3 satıra sarılabilir;
  // değer satırında poliçe no, yenileme no, (varsa ek no) ve ardından "poliçe vadesi aralığı" ile
  // düzenleme (tanzim) tarihi gelir.
  const anadoluTable = up.match(/POL[Iİ][ \t]*[CÇ]?[ \t]*E[ \t]+VADES[Iİ][\s\S]{0,160}?\n[ \t]*(?:(\d{5,8})[ \t]+)?(\d{7,14})[ \t]+(\d{1,3})[ \t]+(?:(\d{1,3})[ \t]+)?(\d{2}[./-]\d{2}[./-]\d{4})(?:-\d{1,2}:\d{2})?[ \t]*-[ \t]*(\d{2}[./-]\d{2}[./-]\d{4})(?:-\d{1,2}:\d{2})?[^\n]*?(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (anadoluTable) {
    if (isEmptyVal(out.police_no)) out.police_no = anadoluTable[2];
    const anadoluEkNo = anadoluTable[4] != null ? parseInt(anadoluTable[4], 10) : 0;
    if (!isNaN(anadoluEkNo) && anadoluEkNo > 0) {
      out.zeyil_no = anadoluEkNo;
      out.police_zeyil_adi = 'Zeyil';
    }
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(anadoluTable[5]);
    if (isEmptyVal(out.tanzim_tarihi)) out.tanzim_tarihi = toIsoDate(anadoluTable[7]);
  }
  // Anadolu paket/işyeri: vade aralığı satırlara bölünmüş gelir
  // ("POLİÇE VADESİ DÜZENLEME TARİHİ ..." / "20/10/2026 -" / "26100279726 0 0 19/10/2026 16:03" / "20/10/2027")
  if (isEmptyVal(out.tanzim_tarihi) || isEmptyVal(out.baslangic_tarihi)) {
    const vadeIdx = up.search(/POLI[ \t]*C[ \t]*E[ \t]+VADESI/);
    if (vadeIdx >= 0) {
      const block = up.slice(vadeIdx, vadeIdx + 400);
      const tanzimSaati = block.match(/(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+\d{1,2}:\d{2}/);
      if (tanzimSaati && isEmptyVal(out.tanzim_tarihi)) out.tanzim_tarihi = toIsoDate(tanzimSaati[1]);
      const vadeAraligi = block.match(/(\d{2}[./-]\d{2}[./-]\d{4})[ \t]*-[\s\S]{0,120}?(\d{2}[./-]\d{2}[./-]\d{4})/);
      if (vadeAraligi && isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(vadeAraligi[1]);
      if (isEmptyVal(out.police_no)) {
        const pnRow = block.match(/\n[ \t]*(\d{8,16})[ \t]+\d{1,3}[ \t]+\d{1,3}(?=[ \t\n])/);
        if (pnRow) out.police_no = pnRow[1];
      }
    }
  }
  // Etiket satırı + değer satırı düzeni (Zürich vb.): "ACENTE NO POLİÇE NO ZEYİLNAME NO
  // TANZİM TARİHİ ..." satırının altındaki değer satırından kolon sırasıyla okunur.
  const labelValueRow = up.match(/POLICE[ \t]*NO[ \t]+ZEYILNAME[ \t]*NO[ \t]+TANZIM[ \t]*TARIHI[^\n]*\n[ \t]*\S+[ \t]+(\d{5,})[ \t]+(\d{1,3})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[^\n]*?(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (labelValueRow) {
    out.police_no = labelValueRow[1];
    out.tanzim_tarihi = toIsoDate(labelValueRow[3]);
    out.baslangic_tarihi = toIsoDate(labelValueRow[4]);
  }
  const zeyilLabelRow = up.match(/POLICE[ \t]*NO[ \t]+ZEYILNAME[ \t]*NO[^\n]*\n[ \t]*\S+[ \t]+\d{5,}[ \t]+(\d{1,3})\b/);
  // Sompo KOBİ Sorumluluk / Yabancı Sağlık: etiket satırı "(MÜŞTERİ NO) ACENTE NO POLİÇE NO EK BELGE YENİLEME ..."
  // olarak gelir; değer satırında poliçe no ve ardından başlangıç-bitiş tarih aralığı yer alır.
  const sompoKobiRow = up.match(/(?:MUSTERI[ \t]*NO[ \t]+)?ACENTE[ \t]*NO[ \t]+POLICE[ \t]*NO[ \t]+EK[ \t]*BELGE[^\n]*\n(?:[^\n\d]*\n)?[ \t]*(?:\d+[ \t]+)?\d+[ \t]+(\d{6,})[ \t]+(\d{1,3})[ \t]+\d+[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (sompoKobiRow) {
    if (isEmptyVal(out.police_no)) out.police_no = sompoKobiRow[1];
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(sompoKobiRow[3]);
  }
  // "Poliçe No [Önceki Poliçe No / Ürün Kodu] Başlangıç Tarihi Bitiş Tarihi" etiket satırı + alt satırda değerler
  // (Allianz seyahat/işyeri, Aksigorta trafik iptal/primsiz vb.)
  const firstLabelRow = up.match(/(?:^|\n)[ \t]*POLICE[ \t]*(?:NO|NUMARASI)[ \t]+(?:(?:ONCEKI[ \t]*POLICE[ \t]*NO|URUN[ \t]*KODU)[ \t]+)?(?:POLICE[ \t]+)?BASLANGIC[ \t]*TARIHI[ \t]+(?:POLICE[ \t]+)?BITIS[ \t]*TARIHI[^\n]*\n[ \t]*([0-9][0-9A-Z\-/]{4,})[ \t]+(?:[0-9A-Z\-/]+[ \t]+)?(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (firstLabelRow) {
    if (isEmptyVal(out.police_no)) out.police_no = firstLabelRow[1];
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(firstLabelRow[2]);
  }
  // Sompo Nakliyat Emtea: "MÜŞTERİ NO ACENTE NO KATİ POLİÇE NO EK BELGE NO ... TEKLİF TARİHİ YÜKLEME TARİHİ"
  const sompoNakRow = up.match(/MUSTERI[ \t]*NO[ \t]+ACENTE[ \t]*NO[ \t]+KATI[ \t]*POLICE[ \t]*NO[^\n]*\n[ \t]*\d+[ \t]+\d+[ \t]+(\d{6,})[ \t]+(\d{1,3})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (sompoNakRow) {
    if (isEmptyVal(out.police_no)) out.police_no = sompoNakRow[1];
    if (isEmptyVal(out.tanzim_tarihi)) out.tanzim_tarihi = toIsoDate(sompoNakRow[3]);
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(sompoNakRow[4]);
  }
  // Uluslararası Yeşil Kart sertifikası: "3 10 2026 2 12 2026 / 116 / 888550581"
  const yesilKartRow = up.match(/\b(\d{1,2})[ \t]+(\d{1,2})[ \t]+(20\d{2})[ \t]+(\d{1,2})[ \t]+(\d{1,2})[ \t]+(20\d{2})[ \t]*\/[ \t]*\d+[ \t]*\/[ \t]*(\d{5,})/);
  if (yesilKartRow) {
    const startIso = `${yesilKartRow[3]}-${yesilKartRow[2].padStart(2, '0')}-${yesilKartRow[1].padStart(2, '0')}`;
    if (isEmptyVal(out.police_no)) out.police_no = yesilKartRow[7];
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = startIso;
    if (isEmptyVal(out.tanzim_tarihi)) out.tanzim_tarihi = startIso;
  }
  // Aksigorta TSS (Medisa): "POLİÇE NO/SANAL POLİÇE NO ... B-20910-6/471467317 884524824 31.08.2026 31.08.2027 18.09.2026"
  const aksigortaTssRow = up.match(/POLICE[ \t]*NO[ \t]*\/[ \t]*SANAL[ \t]*POLICE[ \t]*NO[\s\S]{0,120}?\n[ \t]*([A-Z]?[-0-9]+\/\d+|\d{6,})[ \t]+\d+[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (aksigortaTssRow) {
    const pNo = aksigortaTssRow[1].includes('/') ? aksigortaTssRow[1].split('/').pop() : aksigortaTssRow[1];
    out.police_no = pNo;
    out.baslangic_tarihi = toIsoDate(aksigortaTssRow[2]);
    out.tanzim_tarihi = toIsoDate(aksigortaTssRow[4]);
  }
  // ANA Sigorta: etiket satırı "Acente No Poliçe No Revizyon Zeyil No Tanzim Tarihi Süre Başlangıç Bitiş"
  // (bir alt satıra "No Tarihi Tarihi" sarabilir); değer satırında sırayla
  // acente no, poliçe no, revizyon, zeyil no, tanzim, süre, başlangıç, bitiş gelir.
  const anaRow = up.match(/ACENTE[ \t]+NO[ \t]+POLICE[ \t]+NO[ \t]+REVIZYON[\s\S]{0,160}?\n[ \t]*(\d{3,})[ \t]+(\d{5,})[ \t]+([A-Z0-9\-]{1,4})[ \t]+([A-Z0-9\-]{1,4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+\d{1,4}[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})[ \t]+(\d{2}[./-]\d{2}[./-]\d{4})/);
  if (anaRow) {
    if (isEmptyVal(out.police_no)) out.police_no = anaRow[2];
    if (isEmptyVal(out.tanzim_tarihi)) out.tanzim_tarihi = toIsoDate(anaRow[5]);
    if (isEmptyVal(out.baslangic_tarihi)) out.baslangic_tarihi = toIsoDate(anaRow[6]);
    if (isEmptyVal(out.bitis_tarihi)) out.bitis_tarihi = toIsoDate(anaRow[7]);
    if (/^\d+$/.test(anaRow[4]) && parseInt(anaRow[4], 10) > 0) out.zeyil_no = parseInt(anaRow[4], 10);
  }

  const name = regexInsuredName(text, fileName, companies, policyTypes);
  if (name) out.adi_soyadi = name;

  const plate = grab(up, [
    // Rakam grubu olmayan özel plakalar da (örn: "16 YK") yakalanır
    /PLAKA(?:\s*NO)?\s*:?\s*0?(\d{2}\s?[A-Z]{1,3}(?:\s?\d{2,4})?)\b/,
    /TRUCK\s*NUMBER\s*:?\s*(\d{2}\s?[A-Z]{1,3}(?:\s?\d{2,4})?)\b/,
    // RAY Sigorta vb.: değer etiketten ÖNCE gelir ("16 BPA186PLAKA NO :")
    /(\d{2}\s?[A-Z]{1,3}(?:\s?\d{2,4})?)\s*PLAKA\s*(?:NO|NUMARASI)?/,
  ]) || grab(text, [
    /Plaka[^0-9A-Z]{0,15}(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})/i,
    /(?:Riziko|Ara[çc])[^\n]{0,40}?(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})\b/i,
  ]) || (foldTr(fileName).match(/\b(\d{2}\s?[A-Z]{1,3}\s?\d{2,4})\b/) || [])[1];
  if (plate) out.plaka = plate.replace(/\s+/g, '').toUpperCase();

  const prim = findPrimInText(text);
  if (prim != null) out['brüt_prim'] = prim;

  const cur = detectPremiumCurrency(text) || 'TRY';
  out.para_birimi = cur;
  if (cur === 'TRY') {
    out.kur = 1;
  } else {
    const docRateMatch = up.match(/(?:RATE\s*\/\s*KUR|DOVIZ\s*KURU|\bKUR)\s*:\s*(\d{1,3}[.,]\d{2,4})/);
    if (docRateMatch) {
      const parsedRate = parseFloat(docRateMatch[1].replace(',', '.'));
      if (parsedRate > 1 && parsedRate < 500) out.kur = parsedRate;
    }
  }

  // Açıklama: belge başlığı. Önce metnin EN BAŞINDAKİ büyük harfli başlık,
  // bulunamazsa başlık içeren ilk satır.
  // QR kodları bazı PDF'lerde uzun onaltılık metinler olarak okunur.
  // Yalnızca başlık aramasından çıkar; diğer alanların PDF metnine dokunma.
  const descriptionText = String(text).replace(/\b[A-Fa-f0-9]{20,}\b/g, '')
    .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
  const BAD_DESC = /(ÜNVAN|UNVAN|ADRES|ACENTE|[ÜU]R[ÜU]N\s*KODU|POL[İI]ÇE\s*NO|S[İI]GORTALI\s*NO|S[İI]GORTA\s*ETT[İI]REN|TCK|VERG[İI]|LEVHA|GSM|TEL|MÜŞTER[İI]|YEN[İI]LEME|EK\s*NO|BRANŞ|BRANS|İŞBU|ISBU|İSTİNADEN|ISTINADEN|BEYANINA|TARAFINDAN|YUKARIDA|AŞAĞIDA|ASAGIDA|GENEL\s+ŞART|GENEL\s+SART|TERC[İI]H|TE[ŞS\s]*EKK[ÜU\s]*R|EDER[İI]Z|POL[İI]ÇEM[İI]Z|POL[İI]ÇEN[İI]Z|DE[ĞG\s]*ERL[İI]|OKUDUM|ANLADIM|SAYFALARINI|TESL[İI]M\s*ALDIM|L[İI]M[İI]TLER[İI]|ÇERÇEVES[İI]NDE|CERCEVESINDE|2918|SÖZLEŞME|SOZLESME|MOTORLU\s*ARACIN|ÜÇÜNCÜ|UCUNCU|B[İI]LG[İI]LER[İI]|BILGILERI|ESAS\s*ALINACAKTIR|SINIRLIDIR|AKSESUAR|KAPSAMI|DÜZENLENM[İI]ŞT[İI]R|DUZENLENMISTIR|PR[İI]M[İI]?\s+VE\s+ÖDEME|TEFERRUATI|:)/i;
  const formalTitle = findDocumentTitle(text);
  if (formalTitle) {
    out.description = decodeHtmlEntities(formalTitle);
  }
  const TITLE_END = '(?:ZEYİLNAMESİ|ZEYILNAMESI|ZEYLNAMESİ|ZEYLNAMESI|ZEYİLNAME|ZEYILNAME|SERTİFİKASI|SERTIFIKASI|POLİÇESİ|POLICESI|SİGORTASI|SIGORTASI|TEMİNATI|TEMINATI|SORUMLULUK(?!\\s+(?:ZEY|POL|S[İI]GORTA))|POLİÇE|POLICE)';
  // Baştaki prim/tutar sızıntısını temizle: "783.74 TL SOMPO..." → "SOMPO..."
  if (isEmptyVal(out.description)) {
    const headRaw = descriptionText.slice(0, 500).replace(/\s+/g, ' ').trim()
      .replace(/^[\d.,]+\s*(?:TL|TRY|₺|EUR|USD|GBP)?\s+/i, '');
    const title = headRaw.match(new RegExp(`^([A-ZÇĞİÖŞÜ0-9\\s\\-/().]{10,150}?${TITLE_END})(?=\\s|$)`));
    if (title && !BAD_DESC.test(title[1])) {
      out.description = decodeHtmlEntities(title[1].replace(/\s{2,}/g, ' ').trim());
    }
  }
  // Başlık metnin başında değilse tüm metinde ara
  if (isEmptyVal(out.description)) {
    const fullText = descriptionText.replace(/\s+/g, ' ');
    const titleRe = new RegExp(`([A-ZÇĞİÖŞÜ0-9\\s\\-/().]{10,150}?${TITLE_END})(?=\\s|$)`, 'g');
    const matches = [...fullText.matchAll(titleRe)].filter(m => !BAD_DESC.test(m[1]));
    if (matches.length > 0) {
      const longest = matches.reduce((a, b) => a[1].length >= b[1].length ? a : b);
      const cleaned = longest[1]
        .replace(/^\s*[\d.,]+\s*(?:TL|TRY|₺)?\s*/i, '')
        .replace(/^\s*\d+\s*\/\s*\d+\s+/, '')
        .replace(/\s{2,}/g, ' ').trim();
      out.description = decodeHtmlEntities(cleaned);
    }
  }
  if (isEmptyVal(out.description)) {
    const descCandidates = descriptionText.split('\n')
      .map(l => l.replace(/\s{2,}/g, ' ').trim())
      .filter(l => l.length >= 10 && l.length <= 120 && !BAD_DESC.test(l))
      .filter(l => /(SİGORTA|SIGORTA|POLİÇE|POLICE|ZEYİLNAME|ZEYILNAME|SORUMLULUK)/i.test(l));
    const strong = descCandidates.find(l => /(ZEYİLNAME|ZEYILNAME|POLİÇESİ|POLICESI|SİGORTASI|SIGORTASI)/i.test(l));
    const pick = strong || descCandidates[0];
    if (pick) out.description = decodeHtmlEntities(pick);
  }

  const hepiyiRow = up.match(/MUSTERI\s*NO\.?\s*ACENTE\s*NO\s*POLICE\s*NO[^\n]*\n\s*\d+\s+\d+\s+\d+\s+(\d{1,3})\b/);
  const ankaraRow = up.match(/URUN\s*KODU\s*POLICE\s*NO\s*YENILEME\s*NO\s*ZEYIL\s*NO[^\n]*\n\s*\d+\s+\d+\s+\d+\s+(\d{1,3})\b/);
  const upNoPrevZeyil = up.replace(/ONCEKI\s*POLICE\s*NO[\s\S]{0,120}?EK\s*NO[^\n]*/g, '');
  const zeyilNo = out.zeyil_no ?? hepiyiRow?.[1] ?? ankaraRow?.[1] ?? zeyilLabelRow?.[1] ?? slashRow?.[3] ?? grab(upNoPrevZeyil, [
    /(?:ZEYIL|ZEYL|EK\s*BELGE|EK\s*ZEYIL)\s*NO[ \t:]*(\d{1,3})\b/,
    /EK\s*NO\s*(?:\([^)\n]*\))?\s*(?:\/\s*YENILEME\s*NO)?[ \t:]*(\d{1,3})\b/,
    /EK\s*\/\s*YENILEME\s*NO[ \t:]*(\d{1,3})\s*\/\s*\d+/,
  ]);
  // "Poliçe/Zeyil No: X/N" varsa eğik çizgiden SONRAKİ değer kesin zeyil no'dur
  const zeyilNoNum = policeZeyilSplit
    ? parseInt(policeZeyilSplit[2], 10)
    : (zeyilNo != null ? parseInt(zeyilNo, 10) : null);
  const upFile = foldTr(fileName);
  const upDesc = foldTr(out.description || '');
  const titleIsZeyil = /(?:ZEYILNAMESI|ZEYLNAMESI|ZEYILNAME|ZEYLNAME|EK\s*BELGESI|EKBELGESI|ZEYILI|ZEYLI|ZEYIL)$/.test(upDesc);
  const hasZeyilWord = titleIsZeyil ||
    /\b(?:ZEYIL|ZEYL|IPTAL|IADE|FESIH|TENZIL)/.test(upFile) ||
    /\b(?:ZEYILNAME|ZEYLNAME)\w*|\bZEYIL(?!\s*NO)\w*/.test(up.slice(0, 1500));
  if (zeyilNoNum != null && zeyilNoNum > 0) {
    out.zeyil_no = zeyilNoNum;
    out.police_zeyil_adi = 'Zeyil';
  } else if (titleIsZeyil) {
    out.police_zeyil_adi = 'Zeyil';
  } else if (zeyilNoNum === 0 && !hasZeyilWord) {
    out.zeyil_no = 0;
    out.police_zeyil_adi = 'Poliçe';
  } else if (hasZeyilWord && (zeyilNoNum == null)) {
    out.police_zeyil_adi = 'Zeyil';
  } else {
    out.police_zeyil_adi = 'Poliçe';
  }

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

  // Ankara Sigorta Kasko İptal veya Ray 525 Zeylnamesi gibi belgelerde ana başlık kısa kalmışsa
  // ürün/zeyil başlığını tamamla.
  if (/ARAC\s*SATISINDAN\s*DOLAYI\s*IPTAL/.test(up) && (isEmptyVal(out.description) || !/POLICESI|ZEYLNAMESI|ZEYILNAMESI/.test(foldTr(out.description)))) {
    out.description = 'GENİŞLETİLMİŞ KASKO SİGORTA ZEYLNAMESİ (ARAÇ SATIŞINDAN DOLAYI İPTAL)';
  } else if (/525-\s*ZEYLNAMESI/.test(up) && (isEmptyVal(out.description) || /^525-\s*ZEYLNAMES[İI]$/i.test(out.description))) {
    out.description = 'KARA ARAÇLARI KASKO SİGORTA ZEYLNAMESİ (SATIŞ NEDENİYLE İPTAL)';
  } else if (!isEmptyVal(out.dask_police_no) && (isEmptyVal(out.description) || /^SOMPO\s+S[İI]GORTA$/i.test(out.description))) {
    out.description = 'ZORUNLU DEPREM SİGORTASI POLİÇESİ';
  }
  const subject = grab(text, [/(?:ZEYL|ZEYİL|ZEYIL)[ \t]*KONUSU[ \t:]*([^\n]+)/])
    || grab(text.slice(0, 1800), [
      /(?:^|\n)[ \t]*((?:F[İI]YAT\s*DE[ĞG]\.?\s*(?:[İI]PTAL|TAHAKKUK)\s*ZEYL?[İI]|KISM[İI]\s*[İI]PTAL|REFERANS\s*D[ÜU]ZELTME\s*[İI]ADE|MEBDE[İI]NDEN\s*[İI]PTAL|BA[ŞS]LANGI[ÇC](?:INDAN|TAN)\s*[İI]PTAL|SATI[ŞS]TAN\s*[İI]PTAL|M[ÜU]KERRER\s*POL[İI][ÇC]E\s*NEDEN[İI]\s*[İI]LE\s*[İI]PTAL))[ \t]*(?:\n|$)/i
    ]);
  if (subject) out.zeyil_konusu = subject;
  // Hepiyi, Sompo ve Türkiye: etiket satırını izleyen tablo değerlerini kolon sırasıyla oku.
  const table = up.match(/MUSTERI\s*NO\.?\s*ACENTE\s*NO\s*POLICE\s*NO([^\n]*)\n(?:[ \t-]*\n)?([^\n]+)/);
  if (table) {
    const dateIndex = table[2].search(/\d{1,2}[./-]\d{1,2}[./-]\d{4}/);
    const tokens = (dateIndex < 0 ? '' : table[2].slice(0, dateIndex)).trim().split(/\s+/);
    const dates = table[2].match(DATE_RE) || [];
    const renewal = /YENILEME\s*NO/.test(table[1]);
    const expected = renewal ? 5 : 4;
    if (tokens.length === expected || (!renewal && tokens.length === 3 && /EK\s*BELGE\s*NO/.test(table[1]))) {
      const policyIndex = renewal ? 2 : tokens.length - 2;
      if (/^\d{6,}(?:\/\d+)*$/.test(tokens[policyIndex])) {
        out.police_no = tokens[policyIndex];
        out.zeyil_no = Number(tokens[policyIndex + 1]);
        out.police_zeyil_adi = out.zeyil_no > 0 ? 'Zeyil' : 'Poliçe';
      }
      if (/TANZIM/.test(table[1]) && dates.length >= 3) {
        out.tanzim_tarihi = toIsoDate(dates[0]);
        out.baslangic_tarihi = toIsoDate(dates[1]);
      } else if (dates.length >= 2) out.baslangic_tarihi = toIsoDate(dates[0]);
    }
  }
  // İptal / fesih / iade zeyillerinde düzenlenme (basım) tarihi kontrolü:
  // 1) İleri vadeli poliçenin mebdeinden/başlangıçtan iptalinde üst tablodaki TANZİM TARİHİ ileri vade
  //    başlangıcıyla aynıyken BASIM TARİHİ daha önceyse gerçek düzenlenme tarihi basım tarihidir (örn: Zurich).
  // 2) Belgede hiç tanzim/düzenleme tarihi olmayıp hem ana poliçe hem zeyil "BAŞLAMA TARİHİ" satırı varsa
  //    (örn: Unico devirden fesih zeyili), eski poliçe başlangıcı yerine zeyilin başlama tarihi kullanılır.
  const isCancelDoc = /\b(IPTAL|FESIH|IADE|TENZIL|MEBDEINDEN)\b/.test(upFile + ' ' + up.slice(0, 2500));
  if (isCancelDoc) {
    if (basimIso && out.tanzim_tarihi && out.tanzim_tarihi === out.baslangic_tarihi && basimIso < out.tanzim_tarihi) {
      out.tanzim_tarihi = basimIso;
    } else if (isEmptyVal(out.tanzim_tarihi)) {
      const startMatches = [...up.matchAll(/BASLA(?:MA|NGIC)[ \t]*TARIHI[ \t:]*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/g)]
        .map(m => toIsoDate(m[1])).filter(Boolean);
      const distinctStarts = [...new Set(startMatches)];
      if (distinctStarts.length >= 2) {
        out.tanzim_tarihi = distinctStarts[distinctStarts.length - 1];
      }
    }
  }
  return out;
}

// --- ANA HANDLER ---

const FN_VERSION = 'extractPdfData-v19-fix-insured-name';

Deno.serve(async (req) => {
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const dummyReq = new Request(req.url, { headers: req.headers });
  const base44 = createClientFromRequest(dummyReq);

  let { record_id, file_url, force_extract, ai_prompt, use_llm } = body;
  let extractedData = null;

  try {
    const expectedSecret = Deno.env.get('AGENT_SECRET_TOKEN');
    const incomingSecret = req.headers.get('x-watcher-token') || body?.internal_secret;
    const isInternalWatcher = Boolean(expectedSecret && incomingSecret && String(incomingSecret).trim() === String(expectedSecret).trim());
    const authUser = isInternalWatcher
      ? null
      : await base44.auth.me().catch(() => null);
    if (!isInternalWatcher && !authUser) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.log(`[${FN_VERSION}] use_llm=${body?.use_llm === true} watcher=${isInternalWatcher}`);
    if (!record_id) {
      return Response.json({ error: 'Eksik parametreler' }, { status: 400 });
    }

    const recordList = await base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1);
    const record = recordList[0];
    
    if (!record) {
      return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
    }

    // Yetki: watcher gizli anahtarı veya yetkili kullanıcı (admin / kendi şubesi)
    if (!isInternalWatcher) {
      const authBranch = authUser.branch_id || authUser.data?.branch_id;
      const authExtra = authUser.extra_branch_ids || authUser.data?.extra_branch_ids || [];
      const canAccessRecord = authUser.role === 'admin' ||
        (!!record.branch_id && (record.branch_id === authBranch || authExtra.includes(record.branch_id)));
      if (!canAccessRecord) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    }
    // YZ'ye gönderilecek özel talimat istemciden değil, yalnızca kayıttan (veya admin'den) alınır.
    if (!authUser || authUser.role !== 'admin') ai_prompt = null;

    // SSRF koruması: dosya adresi çağırandan değil, kaydın kendisinden alınır
    const safeFileUrl = assertPublicHttpsUrl(record.file_url || file_url);
    if (!safeFileUrl) {
      return Response.json({ error: 'Geçersiz dosya adresi' }, { status: 400 });
    }
    file_url = safeFileUrl;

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

    const needsDetection = !companyId || !policyTypeId;
    let companiesForDetection = [];
    let policyTypesForDetection = [];
    if (needsDetection) {
      [companiesForDetection, policyTypesForDetection] = await Promise.all([
        getCompaniesCached(base44),
        getPolicyTypesCached(base44)
      ]);
    }

    let pdfText = await extractPdfText(file_url);
    const preOcrText = record.extracted_data?._ocr_text;
    if (!pdfText && typeof preOcrText === 'string' && preOcrText.trim()) {
      pdfText = preOcrText;
      console.log('Metin katmanı yok; watcher OCR metni kullanılıyor');
    }
    console.log(pdfText
      ? `Metin modu: ${pdfText.length} karakter (PDF gönderilmiyor)`
      : 'Vision modu: metin çıkarılamadı, PDF gönderiliyor');

    const existingData = record.extracted_data || {};
    // Metin katmanı yoksa (taranmış PDF) kayıt "Veri Eksik"te kalmasın: YZ vision moduna otomatik geç.
    const visionFallback = !pdfText && use_llm !== true;
    if (visionFallback) {
      console.log('Metin katmanı yok; YZ vision modunda okunacak');
    }
    let extractionResult;
    if (use_llm === true || visionFallback) {
      extractionResult = await extractMissingFields(
        base44, existingData, STANDARD_EXTRACTION_FIELDS, file_url,
        ai_prompt || record.ai_prompt, zeyilTypeGroups,
        needsDetection ? companiesForDetection : null,
        needsDetection ? policyTypesForDetection : null,
        pdfText?.slice(0, MAX_TEXT_CHARS)
      );
    } else {
      const [allCompanies, allTypes] = needsDetection
        ? [companiesForDetection, policyTypesForDetection]
        : await Promise.all([getCompaniesCached(base44), getPolicyTypesCached(base44)]);
      if (!companyId) {
        const detected = matchCompanyInText(pdfText, allCompanies) || matchCompanyByName(record.file_name, allCompanies);
        if (detected) { companyId = detected.id; companyName = detected.name; }
      }
      const customPatterns = await base44.asServiceRole.entities.ExtractionPattern.filter({ is_active: true }, 'priority', 200).catch(() => []);
      const patternData = applyCustomPatterns(pdfText, customPatterns, companyId, policyTypeName);
      const regexData = { ...regexExtractFields(pdfText, record.file_name, allCompanies, allTypes), ...patternData };
      // Eski alt-dizi hatasıyla ("KANAT"/"ANADOLU" → "ANA SİGORTA") yanlış atanmış şirketi temizle
      if (companyName && foldTr(companyName) === 'ANA SIGORTA') {
        const fnameTokens = foldTr(record.file_name || '').split(/[^A-Z0-9]+/);
        if (!fnameTokens.includes('ANA') && !/\bANA\s+SIGORTA\b/.test(foldTr(pdfText))) {
          companyId = null;
          companyName = null;
        }
      }
      // Dosya adı 'CORPUS TRF EK' / 'FERDİ CİNEK İMM' içerse bile belgenin kendi başlığı ve içindeki şirket esastır.
      const textCompany = matchCompanyInText(pdfText, allCompanies) || (!companyId ? matchCompanyByName(record.file_name, allCompanies) : null);
      if (textCompany && textCompany.id !== companyId) {
        companyId = textCompany.id;
        companyName = textCompany.name;
      }
      const titleMatchedType = regexData.description ? matchTypeByKeyword(regexData.description, allTypes) : null;
      if (titleMatchedType && titleMatchedType.id !== policyTypeId) {
        policyTypeId = titleMatchedType.id;
        policyTypeName = titleMatchedType.name;
      } else if (/HAYAT\s*SIGORTASI\s*SERTIFIKASI/.test(foldTr(regexData.description))) {
        const hayat = allTypes.find(t => normalizeText(t.name) === 'hayat');
        if (hayat) { policyTypeId = hayat.id; policyTypeName = hayat.name; }
      }
      const manualKeys = new Set(Array.isArray(existingData._manual_fields) ? existingData._manual_fields : []);
      const merged = { ...existingData };
      for (const [k, v] of Object.entries(regexData)) {
        if (manualKeys.has(k)) continue;
        // Belgeden yeniden bulunan değerler eski otomatik tahminleri düzeltir.
        // Bulunamayan alanlar korunur; kullanıcı düzeltmeleri asla ezilmez.
        if (!isEmptyVal(v)) merged[k] = v;
      }
      if (force_extract) {
        delete merged._auto_filled;
        for (const f of STANDARD_EXTRACTION_FIELDS) {
          if (!manualKeys.has(f.key) && !(f.key in regexData)) merged[f.key] = null;
        }
      }
      extractionResult = { extracted_data: merged };
      if (needsDetection) {
        extractionResult.detected_company_id =
          (matchCompanyByName(record.file_name, allCompanies) || matchCompanyInText(pdfText, allCompanies))?.id || null;
        let detectedTypeObj = matchTypeByName(record.file_name, merged.description, allTypes) || matchTypeByKeyword(pdfText, allTypes);
        // Dain-i Mürtehin / Plaka / Adres zeyillerinde başlıkta branş yazmıyorsa:
        // 1) Ana poliçe kaydından türü al, 2) belgede araç/plaka bilgisi varsa KASKO varsay.
        if (!detectedTypeObj && merged.police_no) {
          const sameNo = await withRateLimitRetry(() =>
            base44.asServiceRole.entities.PolicyRecord.filter({ 'extracted_data.police_no': String(merged.police_no).trim() }, null, 20)
          ).catch(() => []);
          const parentWithType = (sameNo || []).find(r => r.id !== record_id && r.policy_type_name);
          if (parentWithType) {
            detectedTypeObj = allTypes.find(pt => normalizeText(pt.name) === normalizeText(parentWithType.policy_type_name)) || null;
          }
        }
        if (!detectedTypeObj && (!isEmptyVal(merged.plaka) || /\bARAC\s*BILGILERI\b|\bPLAKA\b|\bDAIN[-\s]*I?\s*MURTEHIN\b/.test(foldTr(pdfText)))) {
          detectedTypeObj = allTypes.find(pt => normalizeText(pt.name) === 'kasko') || null;
        }
        extractionResult.detected_policy_type_name = detectedTypeObj?.name || null;
      }
      console.log(`[REGEX-MODE] ${record.file_name} → ${Object.keys(regexData).length} alan (LLM çağrılmadı)`);
    }
    // LLM tahmini yanlış tür seçtiyse başlıktaki kesin ifadeye göre düzelt
    if (Array.isArray(policyTypesForDetection) && policyTypesForDetection.length > 0) {
      const kwType = matchTypeByKeyword(`${record.file_name || ''} ${extractionResult.extracted_data?.description || ''}`, policyTypesForDetection);
      if (kwType) extractionResult.detected_policy_type_name = kwType.name;
    }
    extractedData = extractionResult.extracted_data;
    extractedData._extraction_version = FN_VERSION;
    extractedData._extracted_at = new Date().toISOString();
    delete extractedData._ocr_text;

    // Açıklama bir teminat/açıklama paragrafıysa (YZ yanlış satırı seçtiyse) belge başlığıyla değiştir
    if (pdfText) {
      const currentDesc = String(extractedData.description || '');
      if (!currentDesc || CLAUSE_DESC_RE.test(currentDesc)) {
        const title = findDocumentTitle(pdfText);
        if (title && title !== currentDesc) {
          extractedData.description = title;
          console.log(`Açıklama belge başlığıyla düzeltildi: "${title}"`);
        }
      }
    }

    const premiumCurrency = pdfText ? detectPremiumCurrency(pdfText) : null;
    if (premiumCurrency && !(extractedData._manual_fields || []).includes('para_birimi')) {
      const changed = extractedData.para_birimi !== premiumCurrency;
      extractedData.para_birimi = premiumCurrency;
      if (!(extractedData._manual_fields || []).includes('kur') && (changed || premiumCurrency === 'TRY')) {
        extractedData.kur = premiumCurrency === 'TRY' ? 1 : null;
        delete extractedData.kur_source;
        delete extractedData.kur_date;
        delete extractedData.kur_requested_date;
        extractedData._auto_filled = (extractedData._auto_filled || []).filter(key => key !== 'kur');
      }
    }

    if (typeof extractedData.plaka === 'string' && extractedData.plaka.trim().toLowerCase() === 'null') {
      extractedData.plaka = null;
    }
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

    if (typeof extractedData.adi_soyadi === 'string' && !(extractedData._manual_fields || []).includes('adi_soyadi')) {
      extractedData.adi_soyadi = fixBrokenTurkishWords(extractedData.adi_soyadi)
        .replace(/^\s*\/?\s*(?:[ÜU]nvan[ıi]?|Soyad[ıi]?)\s*:?\s*/i, '')
        .split(/\s+(?:[ÖO]DENECEK|TRAF[İI]K\s*FONU|GARANT[İI]\s*FONU|NET\s*PR[İI]M|BR[ÜU]T\s*PR[İI]M|TOPLAM\s*PR[İI]M|G[İI]DER\s*VERG[İI]S[İI]|TUTAR[I]?|T\.?C\.?\s*K[İI]ML[İI]K|TCKN|VKN|TC\s*K[İI]ML[İI]K|VERG[İI]\s*DA[İI]RES[İI]|S[İI]GORTALI\s*NO)(?:[\s/:]|$)/i)[0]
        .replace(/\s+-?\d[\d.,]*\s*(?:TL|TRY|USD|EUR|GBP|₺|€|\$).*$/i, '')
        .trim();
      const STAFF_OR_BAD_NAME_RE = /^(?:SEL[İI]M\s+YILDIRIM|NAG[İI]HAN\s+YILDIRIM|HAKAN\s+BURAK\s+DEN[İI]ZHAN|TSY\s+S[İI]GORTA.*|S[İI]GORTA\s+ETT[İI]REN|D[ÜU]ZENLEME\s+TAR[İI]H[İI]|AD\s+SOYAD|OLAN\s+ARACI.*)$/i;
      if (STAFF_OR_BAD_NAME_RE.test(extractedData.adi_soyadi) && pdfText) {
        const strippedPdf = stripNonInsuredNameLines(pdfText);
        const curFold = foldTr(extractedData.adi_soyadi);
        const fileFold = foldTr(record.file_name || '');
        const genuinelyInsured = foldTr(strippedPdf).includes(curFold) || fileFold.includes(curFold.split(/\s+/)[0] || '___');
        if (!genuinelyInsured || NON_INSURED_NAME_VALUE_RE.test(extractedData.adi_soyadi)) {
          const realInsured = regexInsuredName(pdfText, record.file_name, [], []);
          if (realInsured && foldTr(realInsured) !== curFold) {
            extractedData.adi_soyadi = realInsured;
          }
        }
      }
    }
    if (typeof extractedData.description === 'string' && !(extractedData._manual_fields || []).includes('description')) {
      extractedData.description = fixBrokenTurkishWords(extractedData.description)
        .replace(/(?<!ANA)\s+POL[İI]ÇE$/i, '')
        .replace(/\s+\d{1,3}(?:\.\d{3})+,\d{2}$/, '')
        .trim();
    }
    if (isEmptyVal(extractedData.adi_soyadi) && pdfText) {
      const cleanedPdfText = stripNonInsuredNameLines(pdfText);
      const pickNameFrom = (src: string | null) => {
        if (!src) return null;
        let val: string | null = null;
        const m1 = src.match(/ADI\s*SOYADI[^\n:]*:\s*([^\n]+)/i);
        if (m1 && m1[1]) {
          val = m1[1].trim();
          const cutMatch = val.match(/\s+(?:ADRES|TCK|VERGİ|SİGORTA|POLİÇE|TANZİM|BAŞLANGIÇ|BRÜT|NET|ÖDENECEK|ODENECEK|TUTAR)\b/i);
          if (cutMatch) val = val.substring(0, cutMatch.index).trim();
          if (!(val.length >= 2 && !/^(null|boş|yok|-|_+)$/i.test(val))) val = null;
        }
        if (!val) {
          const m2 = src.match(/:\s*([^:\n]+?)(?:\s*:[^:\n]*?)?\s*ADI\s*SOYADI/i);
          if (m2 && m2[1]) {
            val = m2[1].trim();
            if (!(val.length >= 2 && !/^(null|boş|yok|-|_+)$/i.test(val))) val = null;
          }
        }
        return val;
      };
      const sigortaliVal = pickNameFrom(sigortaliNameBlock(cleanedPdfText)) || pickNameFrom(cleanedPdfText);
      if (sigortaliVal) {
        extractedData.adi_soyadi = decodeHtmlEntities(sigortaliVal);
        const afSig = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
        if (!afSig.includes('adi_soyadi')) afSig.push('adi_soyadi');
        extractedData._auto_filled = afSig;
      }
    }

    if (pdfText && !(extractedData._manual_fields || []).includes('brüt_prim')) {
      const textPrim = findPrimInText(pdfText);
      const llmPrim = parseAmountSmart(extractedData.brüt_prim);
      if (textPrim != null && Math.abs(textPrim) >= 1) {
        const mismatch = llmPrim == null || Math.abs(Math.abs(llmPrim) - Math.abs(textPrim)) > 0.05;
        if (mismatch) {
          console.log(`Prim düzeltildi: LLM=${llmPrim} → PDF metni=${textPrim}`);
          extractedData.brüt_prim = textPrim;
        }
      }
    }

    if (pdfText) {
      const upText = foldTr(pdfText);
      const upCurrentOnly = upText.replace(/ONCEKI\s*POLICE[\s\S]{0,120}?(?:ZEYIL|EK)[^\n]*/g, '');
      const upTitle = foldTr(extractedData.description || '');
      const titleEndsWithZeyil = /(?:ZEYILNAMESI|ZEYLNAMESI|ZEYILNAME|ZEYLNAME|EK\s*BELGESI|EKBELGESI|ZEYILI|ZEYLI|ZEYIL)$/.test(upTitle);
      const isZeyilNoZero = (extractedData.zeyil_no == null || Number(extractedData.zeyil_no) === 0) && (
        /ZEYIL\s*NO[^0-9\-]{0,15}0(?![0-9])/.test(upCurrentOnly) ||
        /\/0(?![0-9])/.test(String(extractedData.police_no || ''))
      );
      const hasCancelOrZeyilWord = titleEndsWithZeyil || /\b(?:IPTAL|IADE|FESIH|TENZIL|ZEYILNAME|ZEYLNAME)/.test(upCurrentOnly.slice(0, 2000));
      if (titleEndsWithZeyil && !(extractedData._manual_fields || []).includes('police_zeyil_adi')) {
        extractedData.police_zeyil_adi = 'Zeyil';
        extractedData.document_type = 'Zeyil';
      } else if (isZeyilNoZero && !hasCancelOrZeyilWord) {
        extractedData.police_zeyil_adi = 'Poliçe';
        extractedData.document_type = 'Poliçe';
        extractedData.zeyil_no = null;
        extractedData.zeyil_type = null;
      } else if (Number(extractedData.zeyil_no) > 0) {
        extractedData.police_zeyil_adi = 'Zeyil';
        extractedData.document_type = 'Zeyil';
      }
    }

    const documentTitle = extractedData.description || null;

    const titleForCheck = String(documentTitle || '').toLocaleLowerCase('tr-TR');
    const isBilgilendirme = /bilgilendirme\s*metni|bilgilendirme\s*formu/.test(titleForCheck);
    if (isBilgilendirme) {
      extractedData._is_bilgilendirme = true;
    } else if (extractedData._is_bilgilendirme) {
      delete extractedData._is_bilgilendirme;
    }

    // Poliçe yerine TEKLİF yüklenen belgeleri işaretle:
    // Yalnızca başlıkta/açıklamada teklif ifadesi varsa VE belgede poliçe numarası yoksa tekliftir.
    // (Poliçe/kitapçık metinlerinde geçen "teklif" kelimesi yanlış işaretlemeye yol açıyordu.)
    if (pdfText) {
      const upTeklif = String(pdfText).toLocaleUpperCase('tr-TR').replace(/İ/g, 'I');
      const titleNorm = foldTr(`${extractedData.description || ''} ${extractedData.police_zeyil_adi || ''}`);
      const hasTeklifHeading = /TEKLIF\s*(FORMU|NO|NUMARASI|BELGESI|SARTLARI)/.test(upTeklif) || titleNorm.includes('teklif');
      const hasPoliceNoLabel = /POLICE\s*(NO|NUMARASI)/.test(upTeklif) || /POLICY\s*(NO|NUMBER)/.test(upTeklif);
      const hasZeyilWord = /ZEYIL|ZEYLNAME|EK\s*BELGE/.test(upTeklif);
      const hasPoliceNoValue = !isEmptyVal(extractedData.police_no) || !isEmptyVal(extractedData.dask_police_no);
      if (hasTeklifHeading && !hasPoliceNoLabel && !hasPoliceNoValue && !hasZeyilWord) {
        extractedData._is_teklif = true;
      } else if (extractedData._is_teklif) {
        delete extractedData._is_teklif;
      }
    }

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

    let zeyilResult = determineZeyilType(extractedData, zeyilTypeGroups);
    delete extractedData._duplicate_of;
    delete extractedData._duplicate_police_no;

    const fullFold = foldTr([extractedData.police_zeyil_adi, extractedData.zeyil_konusu, extractedData.description]
      .filter(Boolean).join(' '));
    const isRefundDoc = !fullFold.includes('TAHAKKUK') && (
                         fullFold.includes('IADE') || fullFold.includes('IPTAL') || 
                         fullFold.includes('DEVIR') || fullFold.includes('FESIH') || 
                         fullFold.includes('TENZIL') || fullFold.includes('SATIS') ||
                         fullFold.includes('PIRIMSIZ'));
    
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
    
    const markAutoFilled = (key) => {
      const af = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!af.includes(key)) af.push(key);
      extractedData._auto_filled = af;
    };

    if (!isEmptyVal(extractedData['brüt_prim']) && !(extractedData._manual_fields || []).includes('brüt_prim') && (isRefundDoc || isNegativePrim) && zeyilResult.document_type !== 'Zeyil') {
      zeyilResult = { document_type: 'Zeyil', zeyil_type: 'minus' };
      if (totalPrim > 0) {
        extractedData.brüt_prim = -Math.abs(totalPrim);
        markAutoFilled('brüt_prim');
      }
    } else if (!isEmptyVal(extractedData['brüt_prim']) && !(extractedData._manual_fields || []).includes('brüt_prim') && isRefundDoc && zeyilResult.document_type === 'Zeyil') {
      const currentPrim = parseFloat(extractedData.brüt_prim || extractedData.prim || 0);
      if (currentPrim > 0) {
        extractedData.brüt_prim = -Math.abs(currentPrim);
        markAutoFilled('brüt_prim');
      }
      zeyilResult.zeyil_type = extractedData.brüt_prim === 0 ? 'zero' : extractedData.brüt_prim < 0 ? 'minus' : 'plus';
    }

    if (zeyilResult.document_type === 'Zeyil') {
      const curPzaNorm = normalizeText(extractedData.police_zeyil_adi || '');
      if (!curPzaNorm || isDefinitelyPolice(curPzaNorm)) {
        extractedData.police_zeyil_adi = 'Zeyil';
      }
    }
    extractedData.document_type = zeyilResult.document_type;
    extractedData.zeyil_type = zeyilResult.zeyil_type;

    // Belgede başka poliçe numarası yoksa "SBM Poliçe No" değeri poliçe no olarak kullanılır (RAY Sigorta vb.)
    if (isEmptyVal(extractedData.police_no) && pdfText && !(extractedData._manual_fields || []).includes('police_no')) {
      const sbmNo = (String(pdfText).match(/SBM\s*Poli[çc]e\s*(?:No|Numaras[ıi])\s*[:\-]?\s*([0-9][0-9/\-]{5,})/i)
        || foldTr(pdfText).match(/SBM[ \t]*POLICE[ \t]*(?:NO|NUMARASI)[ \t:]*([0-9][0-9/\-]{5,})/)
        || [])[1];
      if (sbmNo) {
        extractedData.police_no = sbmNo.trim();
        markAutoFilled('police_no');
        console.log(`Poliçe no SBM numarasından alındı: ${extractedData.police_no}`);
      }
    }

    const policeNoRaw = extractedData.police_no || extractedData.policeno || '';
    const policeNo = String(policeNoRaw).replace(/\s/g, '').trim();
    const zeyilNoRaw = extractedData.zeyil_no ?? '';
    const zeyilNo = String(zeyilNoRaw).replace(/\s/g, '').trim();
    let sameNoRecords = [];
    if (policeNo) {
      sameNoRecords = await withRateLimitRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter({ 'extracted_data.police_no': policeNo }, null, 50)
      ).catch(() => []) || [];
    }
    const conflictRecord = policeNo
      ? findConflictRecord(sameNoRecords, record_id, zeyilResult.document_type, zeyilNo)
      : null;
    const isDuplicate = !!conflictRecord;

    if (isDuplicate) {
      // Aynı şube + aynı klasör + aynı dosya adıyla 2 kez yüklenmişse (watcher çift gönderimi) mükerrer kopyayı doğrudan sil
      if (
        conflictRecord &&
        conflictRecord.branch_id === record.branch_id &&
        String(conflictRecord.file_name || '').trim().toLocaleUpperCase('tr-TR') === String(record.file_name || '').trim().toLocaleUpperCase('tr-TR') &&
        String(conflictRecord.folder_path || '').trim().toLocaleUpperCase('tr-TR') === String(record.folder_path || '').trim().toLocaleUpperCase('tr-TR')
      ) {
        await base44.asServiceRole.entities.PolicyRecord.delete(record_id).catch(() => {});
        return Response.json({ success: true, deleted_exact_file_duplicate: true });
      }
      extractedData._duplicate_of = conflictRecord?.id || null;
      extractedData._duplicate_police_no = policeNo;
    }

    const requiredFieldKeys = STANDARD_EXTRACTION_FIELDS.filter(f => f.is_required).map(f => f.key);
    const typeNormEarly = normalizeText(policyTypeName || '');
    const isFerdiKaza = ['ferdikaza', 'fk'].some(k => typeNormEarly === k || typeNormEarly.includes('ferdikaza'));
    if (isFerdiKaza && isEmptyVal(extractedData.adi_soyadi)) {
      extractedData.adi_soyadi = 'POLİÇEDE YAZMIYOR';
      const af = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!af.includes('adi_soyadi')) af.push('adi_soyadi');
      extractedData._auto_filled = af;
    }
    if (isEmptyVal(extractedData.tanzim_tarihi)) {
      const baslangic = extractedData.baslangic_tarihi || extractedData.başlangıç_tarihi || extractedData.baslangıc_tarihi;
      if (!isEmptyVal(baslangic)) {
        extractedData.tanzim_tarihi = baslangic;
        const afTanzim = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
        if (!afTanzim.includes('tanzim_tarihi')) afTanzim.push('tanzim_tarihi');
        extractedData._auto_filled = afTanzim;
      }
    }
    // Kur hesabı, tanzim tarihi ve tarih yedeklemesi tamamlandıktan sonra yapılır.
    {
      const primCurrency = String(extractedData.para_birimi || '').toUpperCase();
      if (['EUR', 'USD', 'GBP'].includes(primCurrency)) {
        const manualKur = (extractedData._manual_fields || []).includes('kur');
        const issuedDate = toIsoDate(extractedData.tanzim_tarihi);
        const hasValidKur = parseAmountSmart(extractedData.kur) > 1 &&
          extractedData.kur_source !== 'live' &&
          (extractedData.kur_source !== 'historical' || extractedData.kur_requested_date === issuedDate);
        if (!manualKur && !hasValidKur) {
          const result = await fetchPolicyDateRate(primCurrency, issuedDate);
          extractedData.kur = result?.rate ?? null;
          extractedData.kur_source = result?.source || 'historical';
          extractedData.kur_date = result?.date ?? null;
          extractedData.kur_requested_date = issuedDate;
          const af = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
          if (!af.includes('kur')) af.push('kur');
          extractedData._auto_filled = af;
        }
      }
    }
    if (isEmptyVal(extractedData.para_birimi) && totalPrim === 0) {
      extractedData.para_birimi = 'TRY';
      if (isEmptyVal(extractedData.kur)) extractedData.kur = 1;
      const afPb = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
      if (!afPb.includes('para_birimi')) afPb.push('para_birimi');
      extractedData._auto_filled = afPb;
    }

    // Pirimsiz zeyillerde (plaka/adres/DM değişikliği vb.) ve Yeşil Kart sertifikalarında
    // belgede prim tutarı yoktur; eksik sayılmaz, 0 TL olarak kaydedilir ve listede "0 TL" olarak gösterilir.
    if ((zeyilResult.document_type === 'Zeyil' || typeNormEarly.includes('yesilk')) && isEmptyVal(extractedData.brüt_prim)) {
      const upAll = pdfText ? foldTr(pdfText) : '';
      const hasPremiumFigure = /(BRUT|NET|ODENECEK|TAHSIL|TOPLAM|POLICE)[ \t]+(?:PRIM|PRIMI|TUTAR)[ \t:]*[1-9]/.test(upAll);
      const isDmOrZeroZeyil = /DAIN\s*(?:VE|-?I)?\s*MURTEHIN|EKTEN\s*GELEN[\s\S]{0,120}?PESIN(?:AT)?[ \t]+0[.,]00/.test(upAll);
      if (/P[İI]?R[İI]MS[İI]Z/.test(upAll) || !hasPremiumFigure || isDmOrZeroZeyil || typeNormEarly.includes('yesilk')) {
        extractedData.brüt_prim = 0;
        if (zeyilResult.document_type === 'Zeyil') {
          zeyilResult.zeyil_type = 'zero';
          extractedData.zeyil_type = 'zero';
        }
        const afPirimsiz = Array.isArray(extractedData._auto_filled) ? extractedData._auto_filled : [];
        if (!afPirimsiz.includes('brüt_prim')) afPirimsiz.push('brüt_prim');
        extractedData._auto_filled = afPirimsiz;
      }
    }
    let missingRequired = requiredFieldKeys.filter(k => {
      if (k === 'police_no' && !isEmptyVal(extractedData.dask_police_no)) return false;
      return isEmptyVal(extractedData[k]);
    });
    const typeNorm = normalizeText(policyTypeName || '');
    const isVehiclePolicy = ['trafik', 'kasko', 'imm', 'koltuk', 'arac', 'motorlutasit', 'zmms'].some(k => typeNorm.includes(k));
    // Adres/Risk/Marka değişikliği zeyillerinde veya Bilgilendirme Metni yüklemelerinde plaka belgede yazmayabilir;
    // ana poliçe kaydından veya aynı gün aynı sigortalının araç poliçesinden tamamla.
    if (isVehiclePolicy && isEmptyVal(extractedData.plaka) && policeNo) {
      const sameNoForPlate = await withRateLimitRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter({ 'extracted_data.police_no': policeNo }, null, 20)
      ).catch(() => []);
      let plateFromSibling = (sameNoForPlate || [])
        .map(r => r.extracted_data?.plaka || r.extracted_data?.arac_plaka)
        .find(p => !isEmptyVal(p));
      if (!plateFromSibling && !isEmptyVal(extractedData.adi_soyadi)) {
        const sameInsured = await withRateLimitRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.filter({
            'extracted_data.adi_soyadi': extractedData.adi_soyadi
          }, null, 10)
        ).catch(() => []);
        plateFromSibling = (sameInsured || [])
          .filter(r => r.id !== record_id && r.branch_id === record.branch_id)
          .map(r => r.extracted_data?.plaka || r.extracted_data?.arac_plaka)
          .find(p => !isEmptyVal(p) && !/^(null|boş|yok|-)$/i.test(String(p).trim()));
      }
      if (plateFromSibling) {
        extractedData.plaka = String(plateFromSibling).replace(/\s+/g, '').toUpperCase();
        markAutoFilled('plaka');
      }
    }
    if (isVehiclePolicy && isEmptyVal(extractedData.plaka) && isBilgilendirme) {
      extractedData.plaka = 'BELGEDE YAZMIYOR';
      markAutoFilled('plaka');
    }
    if (isVehiclePolicy && isEmptyVal(extractedData.plaka) && zeyilResult.document_type !== 'Zeyil' && !isBilgilendirme && !missingRequired.includes('plaka')) {
      missingRequired.push('plaka');
    }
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

    // Tek seferlik YZ tamamlama turu: zorunlu alan eksik kaldıysa kaydı "Veri Eksik"e düşürmeden önce
    // YZ ile (metin katmanı yoksa PDF görüntüsünden) eksik alanları doldurmayı dene.
    if (missingRequired.length > 0) {
      const fillable = STANDARD_EXTRACTION_FIELDS.filter(f => missingRequired.includes(f.key));
      if (fillable.length > 0) {
        try {
          const fillRes = await extractMissingFields(
            base44, extractedData, fillable, file_url,
            ai_prompt || record.ai_prompt, zeyilTypeGroups, null, null,
            pdfText ? pdfText.slice(0, MAX_TEXT_CHARS) : null
          );
          const filled = fillRes?.extracted_data || {};
          for (const [k, v] of Object.entries(filled)) {
            if (!isEmptyVal(v)) extractedData[k] = v;
          }
          missingRequired = requiredFieldKeys.filter(k => {
            if (k === 'police_no' && !isEmptyVal(extractedData.dask_police_no)) return false;
            return isEmptyVal(extractedData[k]);
          });
          console.log(`[LLM-FILL] ${record.file_name} → kalan eksik: ${missingRequired.join(', ') || 'yok'}`);
        } catch (e) {
          console.log('[LLM-FILL] başarısız:', e?.message);
        }
      }
    }
    // YZ tamamlama sonrası zeyil türü hâlâ boş kaldıysa prim işaretinden tamamla
    if (zeyilResult.document_type === 'Zeyil' && isEmptyVal(zeyilResult.zeyil_type) && !isEmptyVal(extractedData['brüt_prim'])) {
      const pVal = parseFloat(String(extractedData['brüt_prim']).replace(',', '.'));
      if (!isNaN(pVal)) {
        zeyilResult.zeyil_type = pVal > 0 ? 'plus' : pVal < 0 ? 'minus' : 'zero';
        extractedData.zeyil_type = zeyilResult.zeyil_type;
      }
    }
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
    const msg = String(error?.message || '').toLowerCase();
    const isTransient = error?.status === 429 || error?.status === 500 || error?.status === 502 ||
      msg.includes('rate limit') || msg.includes('429') || msg.includes('500') || msg.includes('502') ||
      msg.includes('invalid file attachment') || msg.includes('timeout') || msg.includes('fetch');
    if (record_id) {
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