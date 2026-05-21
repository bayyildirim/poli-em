import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'Poliçe/Zeyil Adı', type: 'text', extraction_hint: 'Bu belge normal bir poliçe mi, yoksa zeyilname/ek belge mi? KRİTİK: Belgede "Yenileme No" alanı 1 veya daha büyük bir sayı ise bu belge bir YENİLENMİŞ ANA POLİÇEDİR — kesinlikle "Poliçe" yaz, asla zeyil olarak işaretleme. Yenileme No 0 veya boş ise bu kural geçerli değildir. Eğer normal poliçe ise "Poliçe" yaz. Belgede "Ek Açıklama", "Zeyil Konusu", "Zeyil Açıklaması", "Değişiklik Konusu" gibi alanlarda ne zeyili olduğu hakkında ipuçları olabilir — bunlara mutlaka bak. Eğer belgede "Sigortalının Değişmesi Nedeniyle İptal", "Devirden Dolayı Fesih" veya araç satışı kaynaklı iptal geçiyorsa kesinlikle "Satış" yaz. Sadece standart bir iptal ise "İptal" yaz. Eğer plaka değişikliği ise "Plaka Değişikliği" yaz. Adres değişikliği/güncelleme ise "Adres Değişikliği", bedel artışı/değişikliği ise "Bedel Değişikliği", bilgi değişikliği/güncelleme ise "Bilgi Değişikliği" yaz. Diğer türler için ne olduğunu kısaca yaz.', is_required: false },
  { key: 'zeyil_konusu', label: 'Zeyil Konusu', type: 'text', extraction_hint: 'Belgede "Zeyil Konusu", "Zeyilname Konusu", "Zeyil Nedeni", "Değişiklik Konusu", "Zeyil Açıklaması", "Ek Açıklama", "Açıklama", "Değişiklik Sebebi", "İşlem Açıklaması" gibi etiketlerde yazanı aynen al. Bu alandaki bilgi zeyilin ne türü olduğunu anlamaya yardımcı olur (ör: "Adres güncelleme", "Plaka değişikliği", "İptal talebi" vb.). Eğer belgede böyle bir alan yoksa null döndür. Bu alan police_zeyil_adi\'ndan farklıdır — burada zeyilin detaylı sebebi/açıklaması yazılır.', is_required: false },
  { key: 'tanzim_tarihi', label: 'Tanzim Tarihi', type: 'date', extraction_hint: 'Poliçenin tanzim/düzenlenme tarihi. DİKKAT: Bu tarih, başlangıç tarihinden FARKLI olabilir! Tanzim tarihi = poliçenin yazıldığı/düzenlendiği gün. Başlangıç tarihi = sigortanın yürürlüğe girdiği gün. Bunları KARISTIRMA. Şu sırayla ara: 1) Belgede "Tanzim Tarihi", "Düzenleme Tarihi" etiketli alan varsa o tarihi al. 2) Yoksa belgede "İşbu Poliçe ... tarihinde ... tanzim edilmiştir" veya "İşbu Poliçe ... tarihinde ... tanzim ve imza edilmiştir" cümlesini bul — genellikle belgenin alt kısmındadır. O cümledeki tarihi al. ÖNEMLİ: Bu cümlede geçen tarih ile "Başlangıç Tarihi" veya "Sigorta Başlangıcı" farklı olabilir — karıştırma, cümledeki tarihi al. 3) Hiçbiri yoksa başlangıç tarihini yaz. Kesinlikle null döndürme.', is_required: true },
  { key: 'baslangic_tarihi', label: 'Başlangıç Tarihi', type: 'date', extraction_hint: 'Sigorta koruma döneminin başlangıç tarihi. "Başlangıç Tarihi", "Sigorta Başlangıcı", "Yürürlük Tarihi" gibi etiketlerde geçer. DİKKAT: Bu tarih tanzim tarihinden (belgenin düzenlendiği gün) FARKLI olabilir. İkisini karıştırma.', is_required: false },
  { key: 'adi_soyadi', label: 'Adı Soyadı', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı. Maskeleme/yıldız işareti (*) KULLANMA — PDF\'de tam ad yazıyorsa tam adı döndür. Büyük harfle yaz.', is_required: false },
  { key: 'sigortali_adi', label: 'Sigortalı Adı', type: 'text', extraction_hint: 'Sigortalının adı. Maskeleme/yıldız işareti (*) KULLANMA — PDF\'de tam ad yazıyorsa tam adı döndür. Büyük harfle yaz.', is_required: false },
  { key: 'police_no', label: 'Poliçe No', type: 'text', extraction_hint: 'Poliçe numarası. SADECE rakamları döndür, boşluk ve tire ekleme. Örnek: "18837816" (doğru), "18837816 4" (yanlış), "188-378-16" (yanlış).', is_required: false },
  { key: 'plaka', label: 'Plaka', type: 'text', extraction_hint: 'Araç plakası. Standart Türk plaka formatında döndür: "İL HARF SAYI" şeklinde, örn: "16 CDE 60", "34 ABC 123". Maskeleme yapma, PDF\'de ne yazıyorsa aynen al.', is_required: false },
  { key: 'arac_plaka', label: 'Araç Plakası', type: 'text', extraction_hint: 'Araç plakası. Standart Türk plaka formatında döndür: "İL HARF SAYI" şeklinde, örn: "16 CDE 60", "34 ABC 123". Maskeleme yapma, PDF\'de ne yazıyorsa aynen al.', is_required: false },
  { key: 'zeyil_no', label: 'Zeyil No', type: 'text', extraction_hint: 'Zeyilname numarası. Belgede "Zeyil No", "Zeyilname No", "Ek No", "Ek Belge No" gibi etiketlerde aranır. DİKKAT: "Ek Belge" ile "Ek Belge No" farklıdır, "Ek Belge No" değerini (genellikle daha küçük olan sayıyı) al. KRİTİK KURAL: Eğer belge bir POLİÇE değilse (yani iptal, zeyil, tecdit, plaka değişikliği, satış, daini mürtein vb. ise) zeyil_no KESİNLİKLE 0 olamaz, en az 1 olmalıdır. Belgede zeyil/iptal/değişiklik kelimesi geçiyorsa ve zeyil numarası bulamıyorsan null döndür — KESİNLİKLE 0 yazma. Sadece ana poliçelerde "0" yazılabilir veya boş bırakılır.', is_required: false },
  { key: 'prim', label: 'Prim', type: 'currency', extraction_hint: 'Sigorta primi. Eğer "Poliçe Primi" ve "Zeyil Poliçe Primi" ayrı yazılıysa, zeyil poliçe primi değerini al. Belgede net bir prim tutarı yoksa (örneğin plaka değişikliği zeyillerinde) KESİNLİKLE uydurma değer üretme, 0 (sıfır) döndür.', is_required: false },
  { key: 'brüt_prim', label: 'Brüt Prim', type: 'currency', extraction_hint: 'Brüt sigorta primi. Eğer "Poliçe Primi" ve "Zeyil Poliçe Primi" ayrı yazılıysa, zeyil poliçe primi değerini al. Belgede net bir prim tutarı yoksa (örneğin plaka değişikliği zeyillerinde) KESİNLİKLE uydurma değer üretme, 0 (sıfır) döndür.', is_required: false },
  { key: 'prim_tutarı', label: 'Prim Tutarı', type: 'currency', extraction_hint: 'Sigorta primi tutarı. Eğer "Poliçe Primi" ve "Zeyil Poliçe Primi" ayrı yazılıysa, zeyil poliçe primi değerini al. Belgede net bir prim tutarı yoksa KESİNLİKLE uydurma değer üretme, 0 (sıfır) döndür.', is_required: false },
  { key: 'para_birimi', label: 'Para Birimi', type: 'text', extraction_hint: 'Poliçenin para birimi kodu (TRY, EUR, USD vb.). Eğer belirtilmemişse TRY yaz.', is_required: true },
  { key: 'kur', label: 'Kur', type: 'number', extraction_hint: 'Poliçede yazılı döviz kuru. 1 EUR = 38.50 TL ise 38.50 yaz. TRY ise 1 yaz.', is_required: true },
  { key: 'muafiyet', label: 'Muafiyet', type: 'text', extraction_hint: 'Poliçedeki TÜM muafiyet bilgilerini DETAYLI ve TAM METİN olarak çıkar. "Muafiyet", "Muafiyetler", "Tenzili Muafiyet" başlıklarındaki tüm oranları, tutarları, koşulları ve istisnaları listele. KRİTİK: Maddeleri KISALTMA, ÖZETLEME veya kendi cümlenle yazma — PDF\'deki orijinal metni AYNEN ve TAM olarak al. Her muafiyet kalemini ayrı satırda yaz. Örn: "- Yangın muafiyeti: %2 (min 5.000 TL)\n- Sel/su baskını: %20\n- Deprem: %2". Yoksa null döndür.', is_required: false },
  { key: 'ozel_sartlar', label: 'Özel Şartlar', type: 'text', extraction_hint: 'Poliçedeki TÜM özel şartları, ek klozları, kısıtlamaları DETAYLI ve TAM METİN olarak çıkar. "Özel Şartlar", "Ek Şartlar", "Klozlar" başlıklarındaki maddeleri tamamını yaz. Madde numarası veya başlığı olmasa bile altındaki düz metinleri (örneğin "Araç ruhsatının tüzel kişiliğe ait olması durumunda..." gibi önemli kısıtlamaları) mutlaka al. Her maddeyi ayrı satırda listele. KRİTİK: Maddeleri KISALTMA, ÖZETLEME veya kendi cümlenle yazma — PDF\'deki orijinal metni AYNEN ve TAM olarak al. Yoksa null döndür.', is_required: false },
  { key: 'teminatlar', label: 'Teminatlar', type: 'text', extraction_hint: 'Poliçedeki TÜM teminat kalemlerini, limitlerini, tutarlarını ve kapsamlarını DETAYLI ve TAM METİN olarak çıkar. "Teminatlar", "Teminat Tablosu", "Sigorta Bedeli" başlıklarındaki her kalemi ayrı satırda yaz. KRİTİK: Maddeleri KISALTMA, ÖZETLEME veya kendi cümlenle yazma — PDF\'deki orijinal metni AYNEN ve TAM olarak al. Tablo formatı varsa her satırı dahil et. Yoksa null döndür.', is_required: false },
  { key: 'indirimler', label: 'İndirimler / Süprimler', type: 'text', extraction_hint: 'Poliçedeki TÜM indirim ve süprim bilgilerini DETAYLI çıkar. "Hasarsızlık İndirimi", "Erken Ödeme İndirimi", "Süprim", "İndirim", "Kampanya" başlıklarındaki tüm kalemleri oranları ve tutarlarıyla listele. Örn: "- Hasarsızlık İndirimi: %30 (-2.500 TL)\n- Süprim: %15 (+1.200 TL)". Yoksa null döndür.', is_required: false }
];

const POLICY_NUMBER_KEYS = ['police_no', 'yenileme_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];
const FIELD_EQUIVALENTS = {
  police_no: POLICY_NUMBER_KEYS,
  plaka: ['plaka', 'arac_plaka', 'araç_plaka'],
  arac_plaka: ['plaka', 'arac_plaka', 'araç_plaka'],
  adi_soyadi: ['adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı'],
  sigortali_adi: ['adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı'],
  baslangic_tarihi: ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi'],
  'başlangıç_tarihi': ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi'],
  tanzim_tarihi: ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi'],
  'düzenleme_tarihi': ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi']
};

const computeTitleSimilarity = (normA, normB) => {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.9;
  // Character-level Dice coefficient for single-token normalized strings
  const bigrams = (s) => {
    const bg = new Set();
    for (let i = 0; i < s.length - 1; i++) bg.add(s.substring(i, i + 2));
    return bg;
  };
  const setA = bigrams(normA);
  const setB = bigrams(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const bg of setA) { if (setB.has(bg)) intersection++; }
  return (2 * intersection) / (setA.size + setB.size);
};

const TITLE_SIMILARITY_THRESHOLD = 0.85;

const hasMeaningfulValue = (value, key = null) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return false;
    // zeyil_no için "-", boşluk gibi değerleri anlamsız say
    // 0 değeri ise ana poliçe işareti olarak geçerli kabul edilecek
    if (key === 'zeyil_no') {
      const normalized = trimmed.replace(/[\s\-–—_.\/\\]+/g, '');
      if (normalized.length === 0) return false;
      return true;
    }
    return true;
  }
  return true;
};

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const normalizeFieldKey = (value = '') => normalizeText(value);

const isDefinitelyPolice = (normalizedValue) => {
  if (!normalizedValue) return false;
  if (['police', 'policee', 'policepolice', 'policepoliçe', 'poliçe', 'policebelgesi', 'anapolice', 'yenileme', 'yenilepeliçe'].includes(normalizedValue)) return true;
  if (normalizedValue.includes('anapolice') || normalizedValue.includes('yenileme')) return true;
  if (normalizedValue.includes('police') && !normalizedValue.includes('zeyil') && !normalizedValue.includes('iptal') && !normalizedValue.includes('degis') && !normalizedValue.includes('tecdit') && !normalizedValue.includes('iade') && !normalizedValue.includes('tahakkuk') && !normalizedValue.includes('satis') && !normalizedValue.includes('ekbelge')) {
    return true;
  }
  return false;
};

const resolveMappedZeyilType = (rawValue, zeyilTypeGroups = {}) => {
  const normalizedRawValue = normalizeText(rawValue);
  if (!normalizedRawValue) return null;

  if (isDefinitelyPolice(normalizedRawValue)) {
    return 'Poliçe';
  }

  // Özel ifade eşleştirmeleri (zeyilTypeGroups'tan bağımsız sabit kurallar)
  // "Menfaat Bilgisi değiştirilmiştir" veya "Dain ve Mürtehin Değişikliği" gibi ifadeler
  if ((normalizedRawValue.includes('menfaatbilgisi') && normalizedRawValue.includes('degis')) ||
      (normalizedRawValue.includes('dain') && normalizedRawValue.includes('murtein'))) {
    const dmType = Object.keys(zeyilTypeGroups).find(k => {
      const kn = normalizeText(k);
      return kn.includes('dain') && kn.includes('murtein');
    });
    if (dmType) return dmType;
    return 'Daini Mürtein Değişikliği'; // fallback
  }

  // 1. Önce birebir eşleşme dene (tam isim)
  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    if (normalizeText(mainType) === normalizedRawValue) return mainType;
    const matchedAlias = (aliases || []).find((alias) => normalizeText(alias) === normalizedRawValue);
    if (matchedAlias) return mainType;
  }

  // 2. Birebir eşleşme yoksa substring eşleşmesi dene
  // LLM bazen "GENEL ZEYİL - Bilgi Değişikliği" gibi uzun string döndürebiliyor
  // En uzun eşleşmeyi bul (kısa türlerin yanlış pozitif vermemesi için)
  let bestMatch = null;
  let bestMatchLength = 0;
  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    const mainTypeNorm = normalizeText(mainType);
    if (mainTypeNorm && mainTypeNorm !== 'police' && normalizedRawValue.includes(mainTypeNorm) && mainTypeNorm.length > bestMatchLength) {
      bestMatch = mainType;
      bestMatchLength = mainTypeNorm.length;
    }
    for (const alias of (aliases || [])) {
      const aliasNorm = normalizeText(alias);
      if (aliasNorm && normalizedRawValue.includes(aliasNorm) && aliasNorm.length > bestMatchLength) {
        bestMatch = mainType;
        bestMatchLength = aliasNorm.length;
      }
    }
  }
  if (bestMatch) return bestMatch;

  return null;
};

const REFERENCE_CACHE_TTL = 60 * 1000;
const referenceCache = {
  expiresAt: 0,
  companies: null,
  policyTypes: null
};

const MAX_CONCURRENT_EXTRACTIONS = 2; // Rate limit (429) hatalarını ve bekleme süresini azaltmak için eşzamanlı işlem limitini düşürdük

const getReferenceData = async (base44, forceRefresh = false) => {
  const now = Date.now();

  if (!forceRefresh && referenceCache.companies && referenceCache.policyTypes && referenceCache.globalCategories && referenceCache.expiresAt > now) {
    return {
      companies: referenceCache.companies,
      policyTypes: referenceCache.policyTypes,
      globalCategories: referenceCache.globalCategories,
      zeyilTypeGroups: referenceCache.zeyilTypeGroups || {}
    };
  }

  const [companies, policyTypes, userSettings] = await Promise.all([
    withRateLimitRetry(() => base44.asServiceRole.entities.Company.list()),
    withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.list()),
    withRateLimitRetry(() => base44.asServiceRole.entities.UserSettings.filter({ page: 'companies' }))
  ]);

  let globalCategories = [];
  let zeyilTypeGroups = {};
  if (userSettings && userSettings.length > 0) {
    // Collect all unique keys from type_groups across all settings
    const keys = new Set();
    userSettings.forEach(s => {
      try {
        if (s.type_groups) {
          const parsed = JSON.parse(s.type_groups);
          Object.keys(parsed).forEach(k => keys.add(k));
        }
      } catch (e) {}

      try {
        if (s.zeyil_type_groups) {
          const parsed = JSON.parse(s.zeyil_type_groups);
          Object.entries(parsed || {}).forEach(([mainType, aliases]) => {
            zeyilTypeGroups[mainType] = Array.isArray(aliases) ? aliases : [];
          });
        }
      } catch (e) {}
    });
    globalCategories = Array.from(keys);
  }

  // PolicyType entity'sindeki kayıtlardan da ana tür isimlerini ekle
  // Böylece yeni eklenen türler de anında tanınır
  if (policyTypes && policyTypes.length > 0) {
    const existingNorm = new Set(globalCategories.map(c => normalizeText(c)));
    for (const pt of policyTypes) {
      const ptName = (pt.name || '').trim();
      if (ptName && !existingNorm.has(normalizeText(ptName))) {
        globalCategories.push(ptName);
        existingNorm.add(normalizeText(ptName));
      }
      const ptMainCat = (pt.main_category || '').trim();
      if (ptMainCat && !existingNorm.has(normalizeText(ptMainCat))) {
        globalCategories.push(ptMainCat);
        existingNorm.add(normalizeText(ptMainCat));
      }
    }
  }

  // Fallback to basic types if no custom groups are defined
  if (globalCategories.length === 0) {
    globalCategories = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat', 'Yabancı Sağlık', 'Kritik Destek'].map(t => t.toLocaleUpperCase('tr-TR'));
  }

  referenceCache.companies = companies || [];
  referenceCache.policyTypes = policyTypes || [];
  referenceCache.globalCategories = globalCategories;
  referenceCache.zeyilTypeGroups = zeyilTypeGroups;
  referenceCache.expiresAt = now + REFERENCE_CACHE_TTL;

  return {
    companies: referenceCache.companies,
    policyTypes: referenceCache.policyTypes,
    globalCategories: referenceCache.globalCategories,
    zeyilTypeGroups: referenceCache.zeyilTypeGroups
  };
};

const getExistingFieldValue = (data = {}, key) => {
  const candidates = new Set([key, ...(FIELD_EQUIVALENTS[key] || [])]);
  const normalizedCandidates = new Set([...candidates].map(normalizeFieldKey));

  for (const [existingKey, existingValue] of Object.entries(data)) {
    if (!hasMeaningfulValue(existingValue, key)) continue;
    if (candidates.has(existingKey) || normalizedCandidates.has(normalizeFieldKey(existingKey))) {
      return existingValue;
    }
  }

  return undefined;
};

// Post-processing: Poliçe numarasını temizle (boşluk, tire, gereksiz karakterleri kaldır)
// Post-processing: Bozuk Türkçe karakterleri düzelt (PDF encoding sorunları)
const fixTurkishEncoding = (value) => {
  if (!value || typeof value !== 'string') return value;
  // Common mojibake patterns for Turkish characters in PDF extraction
  const replacements = [
    // Ş → various broken forms
    [/Åž/g, 'Ş'], [/Å\u009f/g, 'ş'], [/Å\u0178/g, 'Ş'],
    [/ÅŸ/g, 'ş'], [/Å\u0178/g, 'Ş'],
    // Ğ → various broken forms  
    [/Äž/g, 'Ğ'], [/ÄŸ/g, 'ğ'], [/Ä\u009e/g, 'Ğ'], [/Ä\u009f/g, 'ğ'],
    // Ü → various broken forms
    [/Ãœ/g, 'Ü'], [/Ã¼/g, 'ü'], [/Ã\u009c/g, 'Ü'],
    // Ö → various broken forms
    [/Ã–/g, 'Ö'], [/Ã¶/g, 'ö'], [/Ã\u0096/g, 'Ö'],
    // İ → various broken forms
    [/Ä°/g, 'İ'], [/Ä\u00b0/g, 'İ'],
    // ı → various broken forms
    [/Ä±/g, 'ı'], [/Ä\u00b1/g, 'ı'],
    // Ç → various broken forms
    [/Ã‡/g, 'Ç'], [/Ã§/g, 'ç'], [/Ã\u0087/g, 'Ç'],
    [/\x07/g, 'Ç'], // \u0007 (BEL) character often replaces Ç in some PDFs
    [/\u0007/g, 'Ç'],
    // Additional common double-encoding patterns
    [/Ã¶/g, 'ö'], [/Ã¼/g, 'ü'], [/Ã§/g, 'ç'],
    // Ö as single replacement char
    [/Ã–/g, 'Ö'],
    // Ğ replacing missing letters in "GENİŞLETİLMİŞ"
    [/GENIÖLETİLMİÖ/g, 'GENİŞLETİLMİŞ'],
    [/GEN[Iİ]ÖLET[Iİ]LM[Iİ]Ö/gi, 'GENİŞLETİLMİŞ'],
    [/GEN[Iİ]OLET[Iİ]LM[Iİ]O/gi, 'GENİŞLETİLMİŞ'],
    // Fallback: Ö sometimes shows as single char replacements
    [/\u0130/g, 'İ'], // already correct but ensure
    // Specific insurance words where Ç is replaced by space, bar or weird chars
    [/ARA\s+LAR/g, 'ARAÇLAR'],
    [/ARA\|LAR/g, 'ARAÇLAR'],
    [/ARA\u0000LAR/g, 'ARAÇLAR'],
    [/ARA\[\]LAR/g, 'ARAÇLAR'],
    [/POLİ\s+ESİ/g, 'POLİÇESİ'],
    [/POLİ\|ESİ/g, 'POLİÇESİ'],
    [/POLİ\u0000ESİ/g, 'POLİÇESİ'],
    [/POLİ\[\]ESİ/g, 'POLİÇESİ'],
    [/POLI\s+ESI/g, 'POLİÇESİ'],
    [/ARA\s+LARI/g, 'ARAÇLARI'],
    [/ARA\|LARI/g, 'ARAÇLARI'],
    [/ARA\u0000LARI/g, 'ARAÇLARI'],
    [/ARA\[\]LARI/g, 'ARAÇLARI'],
    // Common mangled words in some specific PDFs (Ş->R, Ğ->E, Ü/Ç->space)
    [/Y[İiIı]E[iIı]T/g, 'YİĞİT'],
    [/deei[ŘřŔŕR]ikliei/g, 'değişikliği'],
    [/Poli\s+ede/g, 'Poliçede'],
    [/poli\s+ede/g, 'poliçede'],
    [/y\s+r\s+rl\s+k/g, 'yürürlük'],
    [/g\s+ncellenmi/g, 'güncellenmi'],
    [/belirtilmemi[ŘřŔŕR]tir/g, 'belirtilmemiştir'],
    [/AV[ŘřŔŕR]AR/g, 'AVŞAR'],
    [/[ŘŔ]/g, 'Ş'], [/[řŕ]/g, 'ş'],
  ];
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = result.replace(pattern, replacement);
  }
  return result;
};

// Recursively fix Turkish encoding in all string values of an object
const fixTurkishEncodingDeep = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const result = Array.isArray(obj) ? [...obj] : { ...obj };
  for (const key of Object.keys(result)) {
    if (typeof result[key] === 'string') {
      result[key] = fixTurkishEncoding(result[key]);
    } else if (Array.isArray(result[key])) {
      result[key] = result[key].map(item => typeof item === 'string' ? fixTurkishEncoding(item) : item);
    } else if (typeof result[key] === 'object' && result[key] !== null) {
      result[key] = fixTurkishEncodingDeep(result[key]);
    }
  }
  return result;
};

const normalizePoliceNo = (value) => {
  if (!value) return value;
  const str = String(value).trim();
  // Sadece rakamlardan oluşan bir poliçe no bekliyoruz — boşluk ve tire kaldır
  const cleaned = str.replace(/[\s\-–—]+/g, '');
  // Eğer temizlenen sonuç hala sayısal değilse orijinali koru
  return /^\d+$/.test(cleaned) ? cleaned : str;
};

// Post-processing: Plakayı standart formata getir (XX YYY 00 veya XX YYYY 00)
const normalizePlaka = (value) => {
  if (!value) return value;
  // Tüm boşlukları/tireleri kaldır, büyük harfe çevir
  const raw = String(value).trim().toLocaleUpperCase('tr-TR').replace(/[\s\-–—]+/g, '');
  if (!raw) return value;
  // Türk plaka formatı: 2 rakam + 1-3 harf + 2-4 rakam (ör: 16CDE60)
  const match = raw.match(/^(\d{1,2})([A-ZÇĞİÖŞÜ]{1,4})(\d{1,4})$/);
  if (match) {
    return `${match[1]} ${match[2]} ${match[3]}`;
  }
  // Eşleşmezse orijinali büyük harfle döndür
  return String(value).trim().toLocaleUpperCase('tr-TR');
};

// Post-processing: Sigortalı adını standart formata getir (yıldız/maskeleme kaldır, büyük harf)
const normalizeSigortaliAdi = (value) => {
  if (!value) return value;
  const str = String(value).trim();
  // Maskeleme yıldızlarını kaldır (ör: GÜL**NİM → GÜLHANİM kalabilir ama en azından tutarlı format sağlanır)
  // Eğer * içeriyorsa bu maskelenmiş veri demek — olduğu gibi bırak çünkü doğru veri değil
  // Ama büyük harfe çevirip fazla boşlukları temizle
  const cleaned = str.replace(/\s+/g, ' ').trim();
  return cleaned.toLocaleUpperCase('tr-TR');
};

const normalizeExistingExtractedData = (data = {}) => {
  const normalized = { ...data };
  const policeNoValue = getExistingFieldValue(normalized, 'police_no');
  const baslangicTarihiValue = getExistingFieldValue(normalized, 'baslangic_tarihi');
  const tanzimTarihiValue = getExistingFieldValue(normalized, 'tanzim_tarihi');
  const plakaValue = getExistingFieldValue(normalized, 'plaka');
  const sigortaliValue = getExistingFieldValue(normalized, 'sigortali_adi');
  const adiSoyadiValue = getExistingFieldValue(normalized, 'adi_soyadi');

  // Yenileme No varlığı kontrolü — değer 1 veya daha büyükse belge ana poliçedir (yenilenmiş), zeyil değil
  // 0 veya boş ise yenileme bilgisi yok demek, normal akış uygulanır
  const hadYenilemeNo = ['yenileme_no', 'yenileme', 'yenilemeno'].some(k => {
    const v = normalized[k];
    if (!hasMeaningfulValue(v)) return false;
    const num = Number(String(v).trim());
    return Number.isFinite(num) && num >= 1;
  });

  POLICY_NUMBER_KEYS.forEach((key) => {
    if (key !== 'police_no') delete normalized[key];
  });

  if (hadYenilemeNo) normalized._had_yenileme_no = true;

  if (hasMeaningfulValue(policeNoValue)) normalized.police_no = normalizePoliceNo(policeNoValue);
  // Tanzim tarihi: eşdeğer alanlardan (düzenleme_tarihi vb.) değer varsa tanzim_tarihi'ye kopyala
  // VE eski eşdeğer anahtarları sil ki tekil tanzim_tarihi alanı kullanılsın
  if (hasMeaningfulValue(tanzimTarihiValue)) {
    normalized.tanzim_tarihi = tanzimTarihiValue;
    // Eşdeğer anahtarları temizle, sadece tanzim_tarihi kalsın
    delete normalized['düzenleme_tarihi'];
    delete normalized['duzenleme_tarihi'];
  }
  if (hasMeaningfulValue(baslangicTarihiValue)) {
    normalized.baslangic_tarihi = baslangicTarihiValue;
    delete normalized['başlangıç_tarihi'];
    delete normalized['baslangıç_tarihi'];
    delete normalized['başlangic_tarihi'];
  }
  if (hasMeaningfulValue(plakaValue)) {
    const normalizedPlaka = normalizePlaka(plakaValue);
    normalized.plaka = normalizedPlaka;
    normalized.arac_plaka = normalizedPlaka;
  }
  // Sigortalı adı normalizasyonu
  const normalizedAdiSoyadi = hasMeaningfulValue(adiSoyadiValue) ? normalizeSigortaliAdi(adiSoyadiValue) : undefined;
  const normalizedSigortali = hasMeaningfulValue(sigortaliValue) ? normalizeSigortaliAdi(sigortaliValue) : undefined;
  if (normalizedAdiSoyadi) normalized.adi_soyadi = normalizedAdiSoyadi;
  if (hasMeaningfulValue(normalizedSigortali || normalizedAdiSoyadi)) normalized.sigortali_adi = normalizedSigortali || normalizedAdiSoyadi;

  return normalized;
};

// Post-processing: Döviz kuru eksikse (TRY dışı para birimi, kur 1 veya null) güncel kuru internetten çek.
const fetchExchangeRate = async (base44, currency) => {
  if (!currency || currency.toUpperCase() === 'TRY') return null;
  try {
    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `Bugün 1 ${currency.toUpperCase()} kaç TRY? Sadece sayısal değeri döndür, başka bir şey yazma. Örn: 38.50`,
      add_context_from_internet: true,
      response_json_schema: {
        type: 'object',
        properties: {
          rate: { type: 'number', description: 'Döviz kuru (1 döviz = ? TRY)' }
        }
      },
      model: 'gemini_3_flash'
    });
    const rate = result?.rate;
    if (rate && typeof rate === 'number' && rate > 1) {
      console.log(`[EXCHANGE RATE] ${currency} → ${rate} TRY`);
      return rate;
    }
  } catch (e) {
    console.warn(`[EXCHANGE RATE] ${currency} kuru alınamadı:`, e.message);
  }
  return null;
};

const isTemporaryExtractionError = (message = '') => {
  const normalized = String(message).toLowerCase();
  return normalized.includes('rate limit') || normalized.includes('too many requests') || normalized.includes('502') || normalized.includes('bad gateway') || normalized.includes('gateway');
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
};

const withRateLimitRetry = async (operation, maxAttempts = 8) => {
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(2000 * (attempt + 1) + Math.random() * 1000);
    }
  }

  throw lastError;
};

const getPolicyRecord = async (base44, recordId) => {
  const records = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ id: recordId }, null, 1));
  return records[0] || null;
};

const isStaleRerun = (record, rerunBatchId) => {
  if (!rerunBatchId) return false;
  return record?.rerun_batch_id !== rerunBatchId;
};

const REQUIRED_FIELDS_FOR_COMPLETION = [
  'tanzim_tarihi',
  'adi_soyadi',
  'police_no',
  'brüt_prim',
];

const REQUIRED_FIELDS_FOR_ZEYIL = [
  'zeyil_no',
];

const checkRequiredFields = (data = {}) => {
  const missing = [];
  for (const key of REQUIRED_FIELDS_FOR_COMPLETION) {
    const value = getExistingFieldValue(data, key);
    if (!hasMeaningfulValue(value)) {
      missing.push(key);
    }
  }
  
  // Plaka kontrolü - Eğer Trafik veya Kasko poliçesiyse plaka zorunludur
  const descNorm = normalizeText(data?.description || '');
  const isVehiclePolicy = descNorm.includes('trafik') || descNorm.includes('kasko') || descNorm.includes('arac') || descNorm.includes('motorlu');
  
  if (isVehiclePolicy && !hasMeaningfulValue(getExistingFieldValue(data, 'plaka'))) {
    missing.push('plaka');
  }
  
  return missing;
};

const determineFinalStatus = async (base44, record, companyId, companyName, dataToSave, detectedTitle, policyTypeName, preloadedTemplates = null) => {
  
  const finalTitleNorm = normalizeText(dataToSave.description || detectedTitle || '');
  if (!companyId) return { status: 'failed', error: 'Şirket bulunamadı.' };

  // Zorunlu alanlar eksikse completed olamaz
  // Zorunlu alanlar eksikse completed olamaz
  const missingRequired = checkRequiredFields(dataToSave);
  // Zeyil belgeler için zeyil_no da zorunlu
  const zeyilNorm = normalizeText(dataToSave.police_zeyil_adi);
  const isZeyilDoc = dataToSave.police_zeyil_adi && !isDefinitelyPolice(zeyilNorm);
  if (isZeyilDoc) {
    for (const key of REQUIRED_FIELDS_FOR_ZEYIL) {
      const value = getExistingFieldValue(dataToSave, key);
      if (!hasMeaningfulValue(value)) missingRequired.push(key);
    }
  }

  // Plaka kontrolünü poliçe türüne göre de kontrol et (sadece description ile değil)
  const policyTypeNorm = normalizeText(policyTypeName || '');
  const isVehiclePolicy = policyTypeNorm.includes('trafik') || policyTypeNorm.includes('kasko') || policyTypeNorm.includes('arac') || policyTypeNorm.includes('motorlu');
  if (isVehiclePolicy && !hasMeaningfulValue(getExistingFieldValue(dataToSave, 'plaka')) && !missingRequired.includes('plaka')) {
    missingRequired.push('plaka');
  }

  if (missingRequired.length > 0) {
    return { status: 'failed', error: `Eksik zorunlu alanlar: ${missingRequired.join(', ')}` };
  }
  
  // Şablonları dışarıdan al (zaten çekilmişse tekrar API çağrısı yapma)
  const templates = preloadedTemplates || await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ 
    company_id: companyId 
  }, null, 100));
  
  const expectedDocType = isZeyilDoc ? 'Zeyil' : 'Poliçe';

  let hasMatchingTemplate = false;
  let matchingTemplateNum = null;
  let bestSim = 0;
  for (const tmpl of templates) {
    const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
    if (!tmplTitle || !finalTitleNorm) continue;
    
    // YENİ: Poliçe/Zeyil ayrımını kesin olarak kontrol et
    const tmplDocType = tmpl.document_type || (tmpl.template_number?.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
    if (tmplDocType !== expectedDocType) continue;

    const sim = computeTitleSimilarity(finalTitleNorm, tmplTitle);
    if (sim >= TITLE_SIMILARITY_THRESHOLD && sim > bestSim) {
       bestSim = sim;
       hasMatchingTemplate = true;
       matchingTemplateNum = tmpl.template_number;
    }
  }
  
  const finalTemplateNumber = record.used_template_number || matchingTemplateNum;

  if (!hasMatchingTemplate || !finalTemplateNumber) {
    return {
      status: 'pending_template',
      error: `Şirket: ${companyName} | Tür/Başlık: ${dataToSave.description || detectedTitle || policyTypeName} için referans şablon yok veya şablon numarası eksik. Lütfen kontrol edip 'Referans Yap' butonuna basın.`
    };
  }
  
  return { status: 'completed', error: null, used_template_number: finalTemplateNumber };
};

// Extraction sonrası: aynı poliçe no + zeyil no + şirket kombinasyonu olan eski kaydı sil
const removeDuplicateByPolicyNo = async (base44, currentRecordId, extractedData, branchId, companyId) => {
  try {
    const policeNo = String(extractedData?.police_no || '').trim();
    const zeyilNo = String(extractedData?.zeyil_no ?? '').trim();

    if (!policeNo || !companyId) return; // Poliçe no veya şirket yoksa kontrol etme

    // Sadece aynı şube ve şirketteki kayıtları çek (5000 yerine 500 yeterli, DB sorgusu çok daha hızlı)
    const allBranchRecords = await withRateLimitRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: branchId, company_id: companyId }, null, 500)
    );

    const currentRecord = allBranchRecords.find(r => r.id === currentRecordId);
    const currentCreatedDate = currentRecord?.created_date ? new Date(currentRecord.created_date) : new Date();

    const duplicates = allBranchRecords.filter(r => {
      if (r.id === currentRecordId) return false;
      const rPoliceNo = String(r.extracted_data?.police_no || '').trim();
      const rZeyilNo = String(r.extracted_data?.zeyil_no ?? '').trim();
      if (!rPoliceNo) return false;
      return rPoliceNo === policeNo && rZeyilNo === zeyilNo;
    });

    for (const dup of duplicates) {
      const dupCreatedDate = dup.created_date ? new Date(dup.created_date) : new Date(0);
      // Watcher loop'unu engellemek için silmek yerine "duplicate" olarak işaretliyoruz.
      // Böylece kayıt DB'de kalır, getServerFiles dosya adını döner ve watcher tekrar yüklemez.
      if (dupCreatedDate < currentCreatedDate) {
        console.log(`[DUPLICATE-MARK] Aynı poliçe/zeyil no: ${policeNo}/${zeyilNo} — eski kayıt işaretleniyor: ${dup.id} (${dup.file_name})`);
        await withRateLimitRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.update(dup.id, {
            extraction_status: 'duplicate',
            extraction_error: `Mükerrer Kayıt: ${currentRecordId} ID'li güncel kayıt kullanılıyor.`
          })
        ).catch(e => console.warn(`[DUPLICATE-MARK] İşaretlenemedi: ${dup.id}`, e.message));
      } else {
        console.log(`[DUPLICATE-MARK] Aynı poliçe/zeyil no: ${policeNo}/${zeyilNo} — mevcut kayıt daha eski, bu kayıt (${dup.id}) korunuyor, mevcut işaretlenecek`);
        await withRateLimitRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.update(currentRecordId, {
            extraction_status: 'duplicate',
            extraction_error: `Mükerrer Kayıt: ${dup.id} ID'li mevcut kayıt kullanılıyor.`
          })
        ).catch(e => console.warn(`[DUPLICATE-MARK] Mevcut işaretlenemedi: ${currentRecordId}`, e.message));
        return; // Mevcut işaretlendi, devam etme
      }
    }
  } catch (e) {
    console.warn('[DUPLICATE-REMOVE] Kontrol sırasında hata:', e.message);
  }
};

const processNextPendingRecord = async (base44, currentRecordId) => {
  const processingRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 20)).catch(() => []);
  const availableSlots = Math.max(0, MAX_CONCURRENT_EXTRACTIONS - processingRecords.length);

  if (availableSlots === 0) return;

  const pendingRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, 'created_date', 20)).catch(() => []);
  const nextRecords = pendingRecords
    .filter(record => record.id !== currentRecordId && record.file_url)
    .slice(0, availableSlots);

  if (nextRecords.length === 0) return;

  await Promise.all(nextRecords.map((nextRecord) =>
    withRateLimitRetry(() => base44.asServiceRole.functions.invoke('runPendingPolicyExtraction', {
      record_id: nextRecord.id
    }), 3).catch(() => null)
  ));
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  const { record_id, file_url: original_file_url, internal_secret, rerun_batch_id, force_extract, force_reextract_all, ai_prompt, police_zeyil_adi } = body;
  let file_url = original_file_url;

  try {
    const isInternalCall = internal_secret && internal_secret === Deno.env.get('AGENT_SECRET_TOKEN');
    const user = isInternalCall ? null : await base44.auth.me();
    if (!isInternalCall && !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!record_id || !file_url) {
      return Response.json({ error: 'Eksik parametreler: record_id, file_url gerekli' }, { status: 400 });
    }

    return await withRateLimitRetry(async () => {
      const record = await getPolicyRecord(base44, record_id);

    if (!record) {
      return Response.json({ error: 'İşlem yapılacak kayıt artık sistemde yok.' }, { status: 404 });
    }

    if (isStaleRerun(record, rerun_batch_id)) {
      return Response.json({
        skipped: true,
        stale: true,
        record_id,
        message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.'
      });
    }

    if (record.extraction_status !== 'processing') {
      await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: 'processing'
      }));
    }

    let policyType;
     let company;
     let fields = [];
     let detectionResult = null;
     let matchedTemplate = null;

    const referenceData = await getReferenceData(base44);
    const companies = Array.isArray(referenceData.companies) ? referenceData.companies : [];
    const allPolicyTypes = Array.isArray(referenceData.policyTypes) ? referenceData.policyTypes : [];
    const globalCategories = referenceData.globalCategories || [];
    const zeyilTypeGroups = referenceData.zeyilTypeGroups || {};

    // Şirket VE tür zaten atanmışsa, force_extract dahil hiçbir koşulda yeniden tespit etme
    let currentPt = null;
    if (record.policy_type_id) {
      currentPt = allPolicyTypes.find(pt => pt.id === record.policy_type_id);
    }

    const shouldDetect = !record.company_id || !record.policy_type_id;

    // EVEN IF we already have a policy_type_id, we MUST detect the document_title if it's missing,
    // because we need it to check against approved templates!
    let currentDescription = record.extracted_data?.description || null;
    
    // YENİ İSTEK: Rerun (toplu yeniden çalıştırma) değilse ve force_extract ise, description'ı yine de tespit ettirebiliriz,
    // Ama kullanıcı özellikle "POLİÇE YÜKLENDİĞİNDE OTOMATİK AÇIKLAMA KONTROLÜ YAPSIN" diyor. 
    // force_extract (modal üzerinden butona basılması) durumunda referans kontrolünü ES GEÇMELİYİZ Kİ
    // zaten referansı olmayan bir poliçeyi zorla YZ ile çıkarabilsin.
    
    const needsTitleDetection = !currentDescription;

    if (!shouldDetect && record.policy_type_id && !needsTitleDetection) {
      policyType = currentPt;

      if (!policyType) {
        const policyTypes = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.filter({ id: record.policy_type_id }, null, 1));
        if (!policyTypes || policyTypes.length === 0) {
          throw new Error(`Poliçe türü bulunamadı (ID: ${record.policy_type_id}).`);
        }
        policyType = policyTypes[0];
      }

      fields = Array.isArray(policyType.extraction_fields) ? policyType.extraction_fields : [];

      if (fields.length === 0) {
        fields = STANDARD_EXTRACTION_FIELDS;
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.update(policyType.id, {
          extraction_fields: STANDARD_EXTRACTION_FIELDS
        }));
        policyType.extraction_fields = STANDARD_EXTRACTION_FIELDS;
      }
    } else {
      // ===== BİRLEŞİK TEK LLM ÇAĞRISI: Şirket/tür tespiti + alan çıkarımı =====
      // Önceki 2 ayrı LLM çağrısı yerine hepsini tek seferde yapıyoruz.

      const companiesIndexed = companies.map((c, i) => ({ idx: i + 1, id: c.id, name: c.name }));
      const companiesList = companiesIndexed.map(c => `${c.idx}. [ID:${c.id}] ${c.name}`).join('\n');
      const categoriesList = globalCategories.map((c, i) => `${i + 1}. ${c}`).join('\n');

      // Standart alanlar her zaman kullanılıyor — fields'i hemen ayarla
      fields = STANDARD_EXTRACTION_FIELDS;

      const existingDataForCombined = normalizeExistingExtractedData(record.extracted_data || {});
      if (rerun_batch_id) delete existingDataForCombined['description'];
      if (force_reextract_all) {
        Object.keys(existingDataForCombined).forEach(k => { if (k !== 'description') delete existingDataForCombined[k]; });
      }

      // Eksik alanları hesapla
      let combinedMissingFields = fields.filter((field) => !hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, field.key)));
      
      // Zeyil reclassification kontrolü
      const combZeyilRaw = existingDataForCombined.police_zeyil_adi || '';
      const combZeyilNorm = normalizeText(combZeyilRaw);
      const combIsPolice = isDefinitelyPolice(combZeyilNorm);
      const combRecordDocType = record.document_type || '';
      const combIsZeyilFromDocType = combRecordDocType === 'Zeyil';
      const combIsZeyil = (!combIsPolice && combZeyilRaw) || combIsZeyilFromDocType;
      const combMappedZeyilType = combIsZeyil ? resolveMappedZeyilType(combZeyilRaw, zeyilTypeGroups) : null;
      const combZeyilIsGeneric = combIsZeyil && (!combZeyilRaw || combZeyilNorm === 'zeyil' || (!combMappedZeyilType || normalizeText(combMappedZeyilType) === 'zeyil'));
      const combRecordZeyilType = record.zeyil_type || '';
      const combRecordZeyilTypeIsGeneric = !combRecordZeyilType || normalizeText(combRecordZeyilType) === 'zeyil';
      const combNeedsZeyilReclassification = combRecordZeyilTypeIsGeneric && (
        (combZeyilIsGeneric && !hasMeaningfulValue(existingDataForCombined.zeyil_konusu)) ||
        (combIsZeyilFromDocType && !combRecordZeyilType)
      );
      if (combNeedsZeyilReclassification) {
        delete existingDataForCombined['zeyil_konusu'];
        delete existingDataForCombined['police_zeyil_adi'];
        if (!combinedMissingFields.some(f => f.key === 'zeyil_konusu')) {
          const zf = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'zeyil_konusu');
          if (zf) combinedMissingFields = [...combinedMissingFields, zf];
        }
        if (!combinedMissingFields.some(f => f.key === 'police_zeyil_adi')) {
          const pf = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'police_zeyil_adi');
          if (pf) combinedMissingFields = [...combinedMissingFields, pf];
        }
      }

      // Alan açıklamalarını oluştur
      const ZEYIL_OPTIONS = ['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği', 'Satış'];
      const combinedFieldDescriptions = combinedMissingFields.map(f => {
        const typeDesc = f.type === 'currency' ? 'Sayısal değer' : f.type === 'number' ? 'Sayısal değer' : f.type === 'date' ? 'Tarih YYYY-MM-DD' : 'Metin';
        let hint = f.extraction_hint || '';
        if (f.key === 'police_no') hint = 'Poliçe, Yenileme, Zeyil veya Ürün No alanlarından herhangi biri olabilir';
        if (f.key === 'police_zeyil_adi') hint = `Belgede poliçe/zeyil alanında ne yazıyorsa aynen çıkar. Liste dışı bir değer de olabilir. Emin değilsen null döndür. Örnekler: ${ZEYIL_OPTIONS.join(', ')}`;
        return `- ${f.label} (key: "${f.key}"): ${typeDesc}${hint ? ' | ' + hint : ''}`;
      }).join('\n');

      // description ve para_birimi/kur alanlarını ekle
      const extraFieldDescs = [];
      if (!hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, 'description'))) {
        extraFieldDescs.push('- description (key: "description"): Poliçe belgesinin başlığı / ürün adı. Örn: "Doğa Konut Paket Sigortası", "Zorunlu Deprem Sigortası", "Trafik Sigortası", "Kasko Sigortası" gibi. Belgenin üst kısmında veya başlık alanında yazan poliçe türü/ürün adını aynen al. KESİNLİKLE boş bırakma.');
      }
      if (!hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, 'para_birimi'))) {
        extraFieldDescs.push('- para_birimi (key: "para_birimi"): Para birimi kodu (TRY, EUR, USD). Belirtilmemişse TRY.');
      }
      if (!hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, 'kur'))) {
        extraFieldDescs.push('- kur (key: "kur"): Döviz kuru (TRY için 1).');
      }

      const allFieldDescs = [combinedFieldDescriptions, ...extraFieldDescs].filter(Boolean).join('\n');

      // Birleşik prompt: tespit + çıkarım
      const combinedPrompt = `Sigorta poliçesi PDF'inden aşağıdaki bilgileri TEK SEFERDE çıkar:

BÖLÜM 1 — TESPİT:
- company_id: Aşağıdaki listeden eşleşen şirketin ID'si (yoksa null)
- company_name: Şirket eşleşmediyse şirket adı (eşleştiyse boş)
- policy_type_name: Sadece "İzin Verilen Ana Türler" listesinden en yakın olanı seç. Liste dışı tür YAZMA.
- document_title: Belge başlığında yazan metni aynen döndür.

BÖLÜM 2 — ALAN ÇIKARIMI:
${allFieldDescs}

Sigorta Şirketleri:
${companiesList}

İzin Verilen Ana Türler:
${categoriesList}

Kurallar:
- Liste dışında ana tür yazma.
- "Poliçe", "Sigorta Poliçesi" gibi genel kelimeleri ana tür sanma.
- Bulamazsan null döndür.
- Tutarlarda sadece sayısal değer ver. Tarihler YYYY-MM-DD olsun.
- Yorum ekleme, sadece JSON dön.
- KRİTİK: Kişisel verileri (isim, plaka, TC no vb.) KESİNLİKLE maskeleme veya sansürleme. Yıldız (*) işareti kullanma. PDF'de ne yazıyorsa AYNEN ve TAM olarak döndür.
- KRİTİK: PDF'den okunan metinlerdeki bozuk veya okunamayan/boşluk olarak gelen karakterleri (?, Ä, Ã, ▯, Ö yerine Z gelmesi, harf yerine boşluk olması vb.) bağlama göre doğru Türkçe harflerle (ş, ğ, ü, ö, ı, ç, İ, Ş, Ğ, Ü, Ö, Ç) KESİNLİKLE DÜZELT. Örn: "SEVİM ZDEMİR" -> "SEVİM ÖZDEMİR", "ARA LARI" -> "ARAÇLARI", "POLİ ESİ" -> "POLİÇESİ", "GENIÖLETİLMİÖ ▯▯▯" -> "GENİŞLETİLMİŞ ÇEVRE DOSTU KASKO". Özellikle bazı PDF'lerde dikdörtgen (▯) veya eksik harfler yüzünden "GENIÖLETİLMİÖ ▯▯▯▯▯ ▯▯▯▯" gibi anlamsız metinler çıkıyorsa, cümlenin orijinal halini tahmin edip (örn: "GENİŞLETİLMİŞ ÇEVRE DOSTU KASKO SİGORTA POLİÇESİ") KESİNLİKLE tamir et. "Ş" harfi "Ř" veya "R" olarak okunabilir (örn: "AVŘAR" -> "AVŞAR", "belirtilmemiRtir" -> "belirtilmemiştir"), "Ğ" harfi "E" olarak okunabilir (örn: "YİEiT" -> "YİĞİT", "deeiRikliei" -> "değişikliği"), "Ü" ve "Ç" harfleri boşluk olarak okunabilir. BU BOZUK KELİMELERİ METNİN ANLAMINA GÖRE KESİNLİKLE DÜZELTEREK YAZ!`;

      // Response schema: tespit + çıkarım alanları birlikte
      const combinedResponseProperties = {
        company_id: { type: 'string' },
        company_name: { type: 'string' },
        policy_type_name: { type: 'string' },
        document_title: { type: 'string' },
      };
      for (const field of combinedMissingFields) {
        combinedResponseProperties[field.key] = {
          type: (field.type === 'number' || field.type === 'currency') ? 'number' : 'string',
          description: field.extraction_hint || field.label
        };
      }
      combinedResponseProperties.police_zeyil_adi = {
        type: 'string',
        description: `Belgede açıkça yazan poliçe/zeyil türü. Normal poliçe ise "Poliçe". Zeyil ise belgede geçen türü yaz. Örnekler: ${ZEYIL_OPTIONS.join(', ')}.`
      };
      if (!hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, 'description'))) {
        combinedResponseProperties.description = { type: 'string', description: 'Belge başlığı' };
      }
      if (!hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, 'para_birimi'))) {
        combinedResponseProperties.para_birimi = { type: 'string', description: 'Para birimi kodu' };
      }
      if (!hasMeaningfulValue(getExistingFieldValue(existingDataForCombined, 'kur'))) {
        combinedResponseProperties.kur = { type: 'number', description: 'Döviz kuru' };
      }

      // AI Insights alanlarını ekle — her madde için { text, quote } yapısı: text=özet, quote=PDF'ten BİREBİR alıntı (arama için)
      const insightItemSchema = {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Türkçe özet/yorum (kullanıcıya gösterilecek metin)' },
          quote: { type: 'string', description: 'PDF\'te BİREBİR geçen 3-15 kelimelik kısa bir cümle veya ifade. Bu metni PDF\'te Ctrl+F ile aratınca BULUNABİLİR olmalı. Kelime kelime PDF\'ten kopyala — özetleme yapma. Eğer maddenin PDF\'te birebir karşılığı yoksa boş string döndür.' }
        },
        required: ['text']
      };
      combinedResponseProperties._ai_warnings = { type: 'array', items: insightItemSchema, description: 'Poliçedeki uyarılar: muafiyet detayları, eksik/tutarsız bilgiler, dikkat gerektiren maddeler. Her madde için PDF\'ten birebir kısa bir alıntı (quote) ekle.' };
      combinedResponseProperties._ai_info = { type: 'array', items: insightItemSchema, description: 'Bilgilendirme: genel değerlendirme, öne çıkan bilgiler, poliçe kapsamı özeti. Her madde için PDF\'ten birebir kısa bir alıntı (quote) ekle.' };
      combinedResponseProperties._ai_ok = { type: 'array', items: insightItemSchema, description: 'Olumlu bulgular: eksiksiz ve tutarlı veriler, iyi kapsam. Her madde için PDF\'ten birebir kısa bir alıntı (quote) ekle.' };

      console.log('[COMBINED] Tek LLM çağrısı: tespit + çıkarım + AI insights, alan sayısı:', Object.keys(combinedResponseProperties).length);

      const combinedResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: combinedPrompt,
        file_urls: [file_url],
        model: 'gemini_3_flash', // GPT'ye göre ~3-4 kat daha hızlıdır
        response_json_schema: {
          type: 'object',
          properties: combinedResponseProperties
        }
      });

      if (!combinedResult) {
        throw new Error('PDF içinden veri çıkarılamadı — boş yanıt');
      }

      // Fix Turkish encoding issues from PDF extraction
      const fixedCombinedResult = fixTurkishEncodingDeep(combinedResult);
      console.log('[COMBINED RESULT]', JSON.stringify(fixedCombinedResult));

      // === Tespit verilerini ayır ===
      detectionResult = {
        company_id: fixedCombinedResult.company_id,
        company_name: fixedCombinedResult.company_name,
        policy_type_name: fixedCombinedResult.policy_type_name,
        document_title: fixedCombinedResult.document_title
      };

      // === Çıkarım verilerini ayır (tespit alanlarını çıkar) ===
      const extractionData = { ...fixedCombinedResult };
      delete extractionData.company_id;
      delete extractionData.company_name;
      delete extractionData.policy_type_name;
      delete extractionData.document_title;

      // AI Insights'ı ayır ve _ai_insights olarak sakla
      const aiInsights = {
        warnings: extractionData._ai_warnings || [],
        info: extractionData._ai_info || [],
        ok: extractionData._ai_ok || [],
        muafiyet: extractionData.muafiyet || '',
        ozel_sartlar: extractionData.ozel_sartlar || '',
        teminatlar: extractionData.teminatlar || ''
      };
      delete extractionData._ai_warnings;
      delete extractionData._ai_info;
      delete extractionData._ai_ok;
      extractionData._ai_insights = aiInsights;

      // Resolve company
      if (detectionResult.company_id) {
        company = companies.find(c => c.id === detectionResult.company_id);
      }
      if (!company && detectionResult.company_name) {
        const detectedCompanyNorm = normalizeText(detectionResult.company_name);
        company = companies.find(c => normalizeText(c.name) === detectedCompanyNorm)
          || companies.find(c => normalizeText(c.name).includes(detectedCompanyNorm))
          || companies.find(c => detectedCompanyNorm.includes(normalizeText(c.name).replace(/sigorta|anonim|turk|sirketi|as/g, '').trim()));
      }
      if (!company) {
        console.error(`[AUTO-CREATE COMPANY] Eşleşme bulunamadı: "${detectionResult.company_name}" — otomatik şirket oluşturma kapatıldı.`);
      }

      // Set description
      if (detectionResult.document_title) {
        currentDescription = detectionResult.document_title;
      }

      let hasMatchingTemplate = false;
      let matchedTemplate = null;

      if (company && currentDescription) {
        const tempZeyilRaw = extractionData.police_zeyil_adi || '';
        const tempZeyilNorm = normalizeText(tempZeyilRaw);
        const tempExpectedDocType = tempZeyilRaw && !isDefinitelyPolice(tempZeyilNorm) ? 'Zeyil' : 'Poliçe';

        const detectedTitleNorm = normalizeText(currentDescription);
        const templates = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ 
          company_id: company.id 
        }, null, 100));
        
        let bestSimilarity = 0;
        for (const tmpl of templates) {
          const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
          if (!tmplTitle || !detectedTitleNorm) continue;
          
          const tmplDocType = tmpl.document_type || (tmpl.template_number?.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
          if (tmplDocType !== tempExpectedDocType) continue;

          const sim = computeTitleSimilarity(detectedTitleNorm, tmplTitle);
          if (sim >= TITLE_SIMILARITY_THRESHOLD && sim > bestSimilarity) {
             bestSimilarity = sim;
             hasMatchingTemplate = true;
             matchedTemplate = tmpl;
          }
        }
      }

      // Tür eşleştirme: Şablon → LLM önerisi → pending_type
      if (matchedTemplate && matchedTemplate.policy_type_id) {
        policyType = allPolicyTypes.find(pt => pt.id === matchedTemplate.policy_type_id);
      }
      if (!policyType && detectionResult.policy_type_name) {
        const rawTypeName = detectionResult.policy_type_name.trim();
        const detectedTypeNorm = normalizeText(rawTypeName);
        policyType = allPolicyTypes.find(pt => normalizeText(pt.name) === detectedTypeNorm);
        if (policyType) {
          console.log(`[EXACT-MATCH TYPE] "${rawTypeName}" → "${policyType.name}" eşleştirildi`);
        } else {
          console.log(`[NO TYPE MATCH] "${rawTypeName}" için mevcut bir PolicyType bulunamadı → pending_type`);
        }
      }

      const latestRecordBeforeStaging = await getPolicyRecord(base44, record_id);
      if (isStaleRerun(latestRecordBeforeStaging, rerun_batch_id)) {
        return Response.json({ skipped: true, stale: true, record_id, message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.' });
      }

      if (company && !policyType && matchedTemplate && matchedTemplate.policy_type_id) {
        const tmplType = allPolicyTypes.find(pt => pt.id === matchedTemplate.policy_type_id);
        if (tmplType) {
          policyType = tmplType;
          console.log(`[TEMPLATE TYPE FALLBACK] Şablondan tür alındı: ${tmplType.name}`);
        }
      }

      if (!company || !policyType) {
        // Şirket/tür bulunamadı — ama çıkarılan verileri yine de kaydet (boşa gitmesin)
        const partialData = { ...(record.extracted_data || {}), ...extractionData };
        if (currentDescription) partialData.description = currentDescription;
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          company_id: company ? company.id : null,
          company_name: company ? company.name : null,
          policy_type_id: null,
          policy_type_name: null,
          extracted_data: partialData,
          extraction_status: 'pending_type',
          extraction_error: 'Şirket veya poliçe türü otomatik olarak tanımlanamadı. Lütfen detaya girerek manuel olarak atayın.'
        }));
        await processNextPendingRecord(base44, record_id);
        return Response.json({ success: true, message: !policyType ? 'Ana tür bulunamadı, manuel tanımlama bekleniyor.' : 'Şirket bulunamadı.' });
      }

      // Şirket ve tür bulundu — kayıt bilgilerini güncelle
      await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        company_id: company.id,
        company_name: company.name,
        policy_type_id: policyType.id,
        policy_type_name: policyType.name,
        extraction_status: 'processing',
        extraction_error: null
      }));

      // Çıkarılan verileri mevcut verilerle birleştir ve doğrudan post-processing'e geç
      // (İkinci LLM çağrısına gerek yok — veriler zaten geldi)
      const mergedCombinedData = { ...existingDataForCombined, ...extractionData };
      if (currentDescription) mergedCombinedData.description = currentDescription;
      const normalizedData = normalizeExistingExtractedData(mergedCombinedData);

      // === POST-PROCESSING başlangıcı (birleşik akış için) ===
      // Frontend'den gelen değer varsa kullan
      if (police_zeyil_adi && police_zeyil_adi.trim()) {
        normalizedData.police_zeyil_adi = police_zeyil_adi.trim();
      }

      const finalAiPromptCombined = (ai_prompt && ai_prompt.trim()) || record.ai_prompt || (matchedTemplate?.ai_prompt);

      // Şablon template_number kaydet
      if (matchedTemplate?.template_number) {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          used_template_number: matchedTemplate.template_number
        })).catch(() => {});
      }

      // Zeyil türü eşleştirmesi
      const combZeyilSourceText = [
        normalizedData.police_zeyil_adi, normalizedData.zeyil_konusu,
        normalizedData.description, detectionResult?.document_title, finalAiPromptCombined
      ].map(v => String(v || '')).join(' ');
      const combZeyilSourceNorm = normalizeText(combZeyilSourceText);

      const combZeyilKonusuNorm = normalizeText(normalizedData.zeyil_konusu);
      if (isDefinitelyPolice(normalizeText(normalizedData.police_zeyil_adi))) {
        if (combZeyilKonusuNorm && combZeyilKonusuNorm.length > 2 && !isDefinitelyPolice(combZeyilKonusuNorm)) {
          normalizedData.police_zeyil_adi = null;
        } else if (!/poli[cç]e/i.test(combZeyilSourceText) || /zeyil|iptal|degisiklik|değişiklik|tecdit|tahakkuk|iade|daini|murtein|satis|satış/.test(combZeyilSourceText)) {
          normalizedData.police_zeyil_adi = null;
        }
      }

      let combZeyilAdiNorm = normalizeText(normalizedData.police_zeyil_adi);
      const combDescNorm = normalizeText(normalizedData.description);
      const combTypeNameNorm = normalizeText(policyType?.name);

      const combInferZeyilType = () => {
        if (combZeyilSourceNorm.includes('sigortalinindegismesinedeniyleiptal') || combZeyilSourceNorm.includes('devirdendolayifesih') || combZeyilSourceNorm.includes('satis')) return 'Satış';
        if ((combZeyilSourceNorm.includes('dain') && combZeyilSourceNorm.includes('murtein')) || (combZeyilSourceNorm.includes('menfaatbilgisi') && combZeyilSourceNorm.includes('degis'))) {
          return Object.keys(zeyilTypeGroups).find(k => { const kn = normalizeText(k); return kn.includes('dain') && kn.includes('murtein'); }) || 'Daini Mürtein Değişikliği';
        }
        for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
          const mainTypeNorm = normalizeText(mainType);
          if (mainTypeNorm && mainTypeNorm !== 'police' && mainTypeNorm !== 'poliçe' && combZeyilSourceNorm.includes(mainTypeNorm)) return mainType;
          for (const alias of (aliases || [])) {
            const aliasNorm = normalizeText(alias);
            if (aliasNorm && combZeyilSourceNorm.includes(aliasNorm)) return mainType;
          }
        }
        if (combZeyilSourceNorm.includes('iade')) return 'İade';
        if (combZeyilSourceNorm.includes('tahakkuk')) return 'Tahakkuk';
        if (combZeyilSourceNorm.includes('iptal')) return 'İptal';
        if (combZeyilSourceNorm.includes('tecdit')) return 'Tecdit';
        if (isDefinitelyPolice(combZeyilSourceNorm)) return 'Poliçe';
        return null;
      };

      const combInferredZeyilType = combInferZeyilType();
      const combMappedZeyilType2 = resolveMappedZeyilType(normalizedData.police_zeyil_adi, zeyilTypeGroups);
      const combInferredIsSpecific = combInferredZeyilType && normalizeText(combInferredZeyilType) !== 'police' && normalizeText(combInferredZeyilType) !== 'zeyil';
      const combMappedIsSpecific = combMappedZeyilType2 && normalizeText(combMappedZeyilType2) !== 'police' && normalizeText(combMappedZeyilType2) !== 'zeyil';

      if (combMappedIsSpecific) {
        normalizedData.police_zeyil_adi = combMappedZeyilType2;
        combZeyilAdiNorm = normalizeText(combMappedZeyilType2);
      } else if (combInferredIsSpecific) {
        normalizedData.police_zeyil_adi = combInferredZeyilType;
        combZeyilAdiNorm = normalizeText(combInferredZeyilType);
      } else if (!combZeyilAdiNorm || combZeyilAdiNorm === 'police' || combZeyilAdiNorm === 'zeyil') {
        if (combInferredZeyilType) {
          normalizedData.police_zeyil_adi = combInferredZeyilType;
          combZeyilAdiNorm = normalizeText(combInferredZeyilType);
        }
      }

      // Satış mantığı
      const combIsAracSigortasi = combTypeNameNorm.includes('trafik') || combTypeNameNorm.includes('kasko') || combTypeNameNorm.includes('arac') || combTypeNameNorm.includes('motorlu');
      const combIsSatis = combIsAracSigortasi && (combZeyilAdiNorm.includes('satis') || combDescNorm.includes('sigortalinindegismesinedeniyleiptal') || combDescNorm.includes('devirdendolayifesih') || combDescNorm.includes('satis'));

      if (combIsSatis) {
        normalizedData.police_zeyil_adi = 'Satış';
        const tanzim = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
        if (hasMeaningfulValue(tanzim)) {
          normalizedData.tanzim_tarihi = tanzim;
          normalizedData.baslangic_tarihi = tanzim;
          normalizedData['başlangıç_tarihi'] = tanzim;
        }
        ['prim', 'brüt_prim', 'prim_tutarı'].forEach(pk => {
          if (normalizedData[pk] && typeof normalizedData[pk] === 'number' && normalizedData[pk] > 0) normalizedData[pk] = -Math.abs(normalizedData[pk]);
        });
      } else {
        const combPrimFieldKeys = ['prim', 'brüt_prim', 'prim_tutarı'];
        const combZeyilDecisionText = [normalizedData.police_zeyil_adi, normalizedData.zeyil_konusu, normalizedData.description, detectionResult?.document_title, finalAiPromptCombined].map(v => String(v || '').toLocaleLowerCase('tr-TR')).join(' ');
        const combHasIade = combZeyilDecisionText.includes('iade');
        const combHasTahakkuk = combZeyilDecisionText.includes('tahakkuk');
        const combHasIptal = combZeyilAdiNorm.includes('iptal') || combDescNorm.includes('iptal');
        const combHasDainiMurtein = combZeyilDecisionText.includes('daini') && combZeyilDecisionText.includes('mürtein') && combZeyilDecisionText.includes('değiş');

        if (combHasDainiMurtein) {
          combPrimFieldKeys.forEach(pk => { if (normalizedData[pk] !== null && normalizedData[pk] !== undefined && normalizedData[pk] !== '') normalizedData[pk] = 0; });
        } else if (combHasIade || combHasIptal) {
          combPrimFieldKeys.forEach(pk => { if (normalizedData[pk] && typeof normalizedData[pk] === 'number' && normalizedData[pk] > 0) normalizedData[pk] = -Math.abs(normalizedData[pk]); });
        } else if (combHasTahakkuk) {
          combPrimFieldKeys.forEach(pk => { if (normalizedData[pk] && typeof normalizedData[pk] === 'number') normalizedData[pk] = Math.abs(normalizedData[pk]); });
        }
      }

      // Allianz sağlık özel kuralı
      const combRecCompanyName = (company?.name || '').toLocaleLowerCase('tr-TR');
      const combRecTypeName = (policyType?.name || '').toLocaleLowerCase('tr-TR');
      const combIsAllianzSaglik = combRecCompanyName.includes('allianz') && (combRecTypeName.includes('sağlık') || combRecTypeName.includes('saglik') || combRecTypeName.includes('tamamlayıcı') || combRecTypeName.includes('tamamlayici'));
      if (combIsAllianzSaglik) {
        const tanzim = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
        if (hasMeaningfulValue(tanzim)) {
          normalizedData.tanzim_tarihi = tanzim;
          normalizedData.baslangic_tarihi = tanzim;
          normalizedData['başlangıç_tarihi'] = tanzim;
        }
      }

      // Zeyil belgelerinde başlangıç tarihi = tanzim tarihi
      const combIsNotMainPolicy = normalizedData.police_zeyil_adi && normalizedData.police_zeyil_adi.toLocaleLowerCase('tr-TR') !== 'poliçe' && normalizedData.police_zeyil_adi.toLocaleLowerCase('tr-TR') !== 'police';
      if (combIsNotMainPolicy) {
        const tanzim = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
        if (hasMeaningfulValue(tanzim)) {
          normalizedData.tanzim_tarihi = tanzim;
          normalizedData.baslangic_tarihi = tanzim;
          normalizedData['başlangıç_tarihi'] = tanzim;
        }
      }

      // Tanzim tarihi fallback
      const combTanzimValue = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
      const combBaslangicValue = normalizedData['baslangic_tarihi'] || normalizedData['başlangıç_tarihi'] || normalizedData['baslangıç_tarihi'];
      if (!hasMeaningfulValue(combTanzimValue) && hasMeaningfulValue(combBaslangicValue)) {
        normalizedData['tanzim_tarihi'] = combBaslangicValue;
      }

      // Yenileme No varsa belge ana poliçedir (yenilenmiş poliçe), zeyil değil
      if (normalizedData._had_yenileme_no) {
        normalizedData.police_zeyil_adi = 'Poliçe';
        if (String(normalizedData.zeyil_no).trim() !== '0') {
           delete normalizedData.zeyil_no;
        }
        console.log('[YENILEME] Yenileme No mevcut → belge "Poliçe" olarak işaretlendi');
      }
      delete normalizedData._had_yenileme_no;

      const combZeyilNoVal = String(normalizedData.zeyil_no || '').trim();
      if (combZeyilNoVal === '0') {
        normalizedData.police_zeyil_adi = 'Poliçe';
        // Zeyil_no = 0 ana poliçelerde geçerlidir, silmiyoruz.
        console.log('[ZEYIL NO = 0] Zeyil No 0 bulundu → belge "Poliçe" olarak işaretlendi');
      } else {
        const combCurrentPoliceZeyilNorm = normalizeText(normalizedData.police_zeyil_adi);
        const combIsMarkedAsZeyil = normalizedData.police_zeyil_adi && !isDefinitelyPolice(combCurrentPoliceZeyilNorm);
        if (combIsMarkedAsZeyil && combZeyilNoVal === '') {
          delete normalizedData.zeyil_no;
          console.log('[ZEYIL VALIDATION] Belge zeyil ama zeyil_no boş → zeyil_no silindi, failed olarak işaretlenecek');
        }
      }

      // police_zeyil_adi null fallback
      if (!hasMeaningfulValue(normalizedData.police_zeyil_adi)) {
        normalizedData.police_zeyil_adi = 'Poliçe';
        normalizedData._auto_assigned_document_type = true;
      }

      // Document type & zeyil type derivation
      const combFinalMappedZeyilType = resolveMappedZeyilType(normalizedData.police_zeyil_adi, zeyilTypeGroups);
      const combFinalZeyilValue = combFinalMappedZeyilType || normalizedData.police_zeyil_adi;
      const combNormalizedZeyilValue = normalizeText(combFinalZeyilValue);
      const combIsPoliceDocument = isDefinitelyPolice(combNormalizedZeyilValue);
      const combDerivedDocumentType = combIsPoliceDocument ? 'Poliçe' : (combFinalZeyilValue ? 'Zeyil' : null);
      const combDerivedZeyilType = combDerivedDocumentType === 'Zeyil' ? combFinalZeyilValue : null;

      // Döviz kuru kontrolü: TRY dışı para birimi + kur 1 veya null → güncel kuru çek
      const combCurrency = String(normalizedData.para_birimi || '').toUpperCase();
      const combKur = normalizedData.kur;
      if (combCurrency && combCurrency !== 'TRY' && (!combKur || combKur === 1)) {
        const fetchedRate = await fetchExchangeRate(base44, combCurrency);
        if (fetchedRate) {
          normalizedData.kur = fetchedRate;
        }
      }

      // Prim sign from template
      const combEffectivePrimSign = matchedTemplate?.prim_sign || null;
      if (combEffectivePrimSign) {
        ['prim', 'brüt_prim', 'prim_tutarı'].forEach(pk => {
          if (normalizedData[pk] != null && normalizedData[pk] !== '' && typeof normalizedData[pk] === 'number') {
            if (combEffectivePrimSign === 'zero') normalizedData[pk] = 0;
            else if (combEffectivePrimSign === 'minus') normalizedData[pk] = -Math.abs(normalizedData[pk]);
            else if (combEffectivePrimSign === 'plus') normalizedData[pk] = Math.abs(normalizedData[pk]);
          }
        });
      }

      // Stale check
      if (rerun_batch_id) {
        const latestCheck = await getPolicyRecord(base44, record_id);
        if (isStaleRerun(latestCheck, rerun_batch_id)) {
          return Response.json({ skipped: true, stale: true, record_id, message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.' });
        }
      }

      // Final status
      const combFinalCompanyId = company.id;
      const combFinalTemplates = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ company_id: combFinalCompanyId }, null, 100)).catch(() => []);
      const combStatusInfo = await determineFinalStatus(base44, record, combFinalCompanyId, company.name, normalizedData, null, policyType.name, combFinalTemplates);

      const combUpdateFinalPayload = {
        extracted_data: normalizedData,
        document_type: combDerivedDocumentType,
        zeyil_type: combDerivedZeyilType,
        policy_type_name: policyType.name,
        extraction_status: combStatusInfo.status,
        extraction_error: combStatusInfo.error
      };
      if (combStatusInfo.used_template_number) combUpdateFinalPayload.used_template_number = combStatusInfo.used_template_number;

      await base44.asServiceRole.entities.PolicyRecord.update(record_id, combUpdateFinalPayload);

      // Duplicate kontrolü: aynı poliçe no + zeyil no + şirket kombinasyonu
      await removeDuplicateByPolicyNo(base44, record_id, normalizedData, record.branch_id, combFinalCompanyId);

      await processNextPendingRecord(base44, record_id);

      return Response.json({ success: true, extracted_data: normalizedData });
    }

    // ===== MEVCUT ŞİRKET/TÜR OLAN KAYITLAR İÇİN STANDART AKIŞ =====
    // (shouldDetect=false — şirket ve tür zaten atanmış, sadece eksik alanları çıkar)

    // police_zeyil_adi ve tanzim_tarihi alanlarını her zaman ekle (yoksa)
    const hasPoliceZeyilField = fields.some(f => f.key === 'police_zeyil_adi');
    if (!hasPoliceZeyilField) {
      const zeyilField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'police_zeyil_adi');
      if (zeyilField) fields = [zeyilField, ...fields];
    }
    const hasTanzimField = fields.some(f => f.key === 'tanzim_tarihi' || f.key === 'düzenleme_tarihi' || f.key === 'duzenleme_tarihi');
    if (!hasTanzimField) {
      const tanzimField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'tanzim_tarihi');
      if (tanzimField) fields = [...fields, tanzimField];
    }
    const hasZeyilNoField = fields.some(f => f.key === 'zeyil_no');
    if (!hasZeyilNoField) {
      const zeyilNoField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'zeyil_no');
      if (zeyilNoField) fields = [...fields, zeyilNoField];
    }
    const hasZeyilKonusuField = fields.some(f => f.key === 'zeyil_konusu');
    if (!hasZeyilKonusuField) {
      const zeyilKonusuField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'zeyil_konusu');
      if (zeyilKonusuField) fields = [...fields, zeyilKonusuField];
    }

    const existingData = normalizeExistingExtractedData(record.extracted_data || {});

    // Rerun'da description'ı sil, yeniden çıkartsın
    if (rerun_batch_id) {
      delete existingData['description'];
    }
    
    if (force_reextract_all) {
      Object.keys(existingData).forEach(k => {
        if (k !== 'description') delete existingData[k];
      });
    }

    // Allianz sağlık poliçelerinde düzenleme_tarihi her zaman çıkarılmalı
    const recCompanyName = (record.company_name || company?.name || '').toLocaleLowerCase('tr-TR');
    const recTypeName = (record.policy_type_name || policyType?.name || '').toLocaleLowerCase('tr-TR');
    const isAllianzSaglik = recCompanyName.includes('allianz') && (recTypeName.includes('sağlık') || recTypeName.includes('saglik') || recTypeName.includes('tamamlayıcı') || recTypeName.includes('tamamlayici'));

    if (isAllianzSaglik) {
      // Tanzim tarihini zorla yeniden çıkar
      delete existingData['tanzim_tarihi'];
      delete existingData['düzenleme_tarihi'];
      delete existingData['duzenleme_tarihi'];

      // Tanzim tarihi alanını extraction fields'e ekle (yoksa)
      const hasTanzimField2 = fields.some(f => f.key === 'tanzim_tarihi' || f.key === 'düzenleme_tarihi' || f.key === 'duzenleme_tarihi');
      if (!hasTanzimField2) {
        fields = [...fields, {
          key: 'tanzim_tarihi',
          label: 'Tanzim Tarihi',
          type: 'date',
          extraction_hint: 'Poliçenin tanzim/düzenlenme tarihi. "... tarihinde düzenlenmiştir" gibi ifadelerde geçen tarih',
          is_required: true
        }];
      }
    }

    // force_reextract_all varsa matchedTemplate'i bul (eğer daha bulunmadıysa)
    if (force_reextract_all && !matchedTemplate && company && currentDescription) {
      const tempZeyilRaw = existingData.police_zeyil_adi || '';
      const tempZeyilNorm = normalizeText(tempZeyilRaw);
      const tempExpectedDocType = tempZeyilRaw && !isDefinitelyPolice(tempZeyilNorm) ? 'Zeyil' : 'Poliçe';

      const detectedTitleNorm = normalizeText(currentDescription);
      const templates = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ 
        company_id: company.id 
      }, null, 100));
      
      let bestFRSim = 0;
      for (const tmpl of templates) {
        const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
        if (!tmplTitle || !detectedTitleNorm) continue;

        const tmplDocType = tmpl.document_type || (tmpl.template_number?.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
        if (tmplDocType !== tempExpectedDocType) continue;

        const sim = computeTitleSimilarity(detectedTitleNorm, tmplTitle);
        if (sim >= TITLE_SIMILARITY_THRESHOLD && sim > bestFRSim) {
           bestFRSim = sim;
           matchedTemplate = tmpl;
        }
      }
    }

    // force_reextract_all durumunda bile HER ZAMAN poliçenin kendi PDF'ini kullan
    // Şablon PDF'i başka birinin poliçesi olabilir, kişisel veriler yanlış çıkar
    // file_url değiştirilmez — poliçenin orijinal PDF'i kullanılır

    let missingFields = fields.filter((field) => !hasMeaningfulValue(getExistingFieldValue(existingData, field.key)));
    const shouldExtractCurrencyFields = !hasMeaningfulValue(getExistingFieldValue(existingData, 'para_birimi')) || !hasMeaningfulValue(getExistingFieldValue(existingData, 'kur'));

    // Zeyil belgelerinde zeyil_type belirsizse (null veya genel "Zeyil") skip etme,
    // LLM'den zeyil_konusu çıkarmasını sağla ki spesifik tür belirlenebilsin
    const currentZeyilRaw = existingData.police_zeyil_adi || '';
    const currentZeyilNorm = normalizeText(currentZeyilRaw);
    const currentIsPolice = isDefinitelyPolice(currentZeyilNorm);
    // document_type "Zeyil" ise ama police_zeyil_adi boş/genel ise de zeyil olarak kabul et
    const recordDocType = record.document_type || '';
    const currentIsZeyilFromDocType = recordDocType === 'Zeyil';
    const currentIsZeyil = (!currentIsPolice && currentZeyilRaw) || currentIsZeyilFromDocType;
    const currentMappedZeyilType = currentIsZeyil ? resolveMappedZeyilType(currentZeyilRaw, zeyilTypeGroups) : null;
    // Genel zeyil kontrolü: police_zeyil_adi boş, "Zeyil", veya map edilemiyorsa
    const currentZeyilIsGeneric = currentIsZeyil && (
      !currentZeyilRaw || 
      currentZeyilNorm === 'zeyil' || 
      (!currentMappedZeyilType || normalizeText(currentMappedZeyilType) === 'zeyil')
    );
    // record.zeyil_type de boşsa veya genel "Zeyil" ise reclassification gerekli
    const recordZeyilType = record.zeyil_type || '';
    const recordZeyilTypeNorm = normalizeText(recordZeyilType);
    const recordZeyilTypeIsGeneric = !recordZeyilType || recordZeyilTypeNorm === 'zeyil';
    // Reclassification gerekli: zeyil_type boş/genel VE (police_zeyil_adi de genel VEYA document_type "Zeyil" ama zeyil_type boş)
    const needsZeyilReclassification = recordZeyilTypeIsGeneric && (
      (currentZeyilIsGeneric && !hasMeaningfulValue(existingData.zeyil_konusu)) ||
      (currentIsZeyilFromDocType && !recordZeyilType)
    );

    // Zeyil türü belirsizse, zeyil_konusu ve police_zeyil_adi'yi zorla yeniden çıkar
    if (needsZeyilReclassification) {
      delete existingData['zeyil_konusu'];
      delete existingData['police_zeyil_adi'];
      // missingFields'e zeyil_konusu ekle (yoksa)
      const hasZeyilKonusu = missingFields.some(f => f.key === 'zeyil_konusu');
      if (!hasZeyilKonusu) {
        const zeyilKonusuField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'zeyil_konusu');
        if (zeyilKonusuField) missingFields = [...missingFields, zeyilKonusuField];
      }
      const hasPoliceZeyilAdi = missingFields.some(f => f.key === 'police_zeyil_adi');
      if (!hasPoliceZeyilAdi) {
        const policeZeyilAdiField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'police_zeyil_adi');
        if (policeZeyilAdiField) missingFields = [...missingFields, policeZeyilAdiField];
      }
      console.log('[ZEYIL RECLASSIFICATION] Zeyil türü belirsiz, zeyil_konusu ve police_zeyil_adi yeniden çıkarılacak');
    }

    if (missingFields.length === 0 && !shouldExtractCurrencyFields && !force_extract && !needsZeyilReclassification) {
      // Stale check sadece rerun'da gerekli
      if (rerun_batch_id) {
        const latestCheck = await getPolicyRecord(base44, record_id);
        if (isStaleRerun(latestCheck, rerun_batch_id)) {
          return Response.json({ skipped: true, stale: true, record_id, message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.' });
        }
      }
      const latestRecordBeforeSkipComplete = record;

      // Şablonları bir kez çek, determineFinalStatus'a geç
      const skipCompanyId = company?.id || latestRecordBeforeSkipComplete.company_id;
      const skipTemplates = skipCompanyId ? await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ company_id: skipCompanyId }, null, 100)).catch(() => []) : [];
      const statusInfo = await determineFinalStatus(base44, latestRecordBeforeSkipComplete, skipCompanyId, company?.name || latestRecordBeforeSkipComplete.company_name, existingData, null, policyType?.name || latestRecordBeforeSkipComplete.policy_type_name, skipTemplates);

      // Derive document_type and zeyil_type from existing police_zeyil_adi even when skipping
      const skipZeyilRaw = existingData.police_zeyil_adi || '';
      const skipZeyilNorm = normalizeText(skipZeyilRaw);
      const skipIsPolice = isDefinitelyPolice(skipZeyilNorm);
      let skipDocumentType = skipIsPolice ? 'Poliçe' : (skipZeyilRaw ? 'Zeyil' : null);
      let skipZeyilType = skipDocumentType === 'Zeyil' ? resolveMappedZeyilType(skipZeyilRaw, zeyilTypeGroups) : null;
      // resolveMappedZeyilType null döndüyse skipZeyilRaw'ı KULLANMA — genel "Zeyil" gibi belirsiz değerler kalmasın

      // Eğer zeyil_type bulunamadıysa veya genel "Zeyil" ise, dinamik eşleştirme dene
      const skipZeyilIsGeneric = !skipZeyilType || normalizeText(skipZeyilType) === 'zeyil';
      if (skipZeyilIsGeneric || skipDocumentType === null) {
        const skipSourceText = [skipZeyilRaw, existingData.description, existingData.zeyil_konusu].map(v => String(v || '')).join(' ');
        const skipSourceNorm = normalizeText(skipSourceText);

        // Önce özel ifade eşleştirmeleri (sabit kurallar)
        let skipInferred = null;
        if (skipSourceNorm.includes('sigortalinindegismesinedeniyleiptal') || skipSourceNorm.includes('devirdendolayifesih') || skipSourceNorm.includes('satis')) {
          skipInferred = 'Satış';
        } else if ((skipSourceNorm.includes('dain') && skipSourceNorm.includes('murtein')) || (skipSourceNorm.includes('menfaatbilgisi') && skipSourceNorm.includes('degis'))) {
          skipInferred = Object.keys(zeyilTypeGroups).find(k => { const kn = normalizeText(k); return kn.includes('dain') && kn.includes('murtein'); }) || 'Daini Mürtein Değişikliği';
        }

        // Dinamik eşleştirme: zeyilTypeGroups'taki ana türleri ve alias'ları kontrol et
        if (!skipInferred) {
          for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
            const mainTypeNorm = normalizeText(mainType);
            if (mainTypeNorm && mainTypeNorm !== 'police' && skipSourceNorm.includes(mainTypeNorm)) {
              skipInferred = mainType;
              break;
            }
            for (const alias of (aliases || [])) {
              const aliasNorm = normalizeText(alias);
              if (aliasNorm && skipSourceNorm.includes(aliasNorm)) {
                skipInferred = mainType;
                break;
              }
            }
            if (skipInferred) break;
          }
        }

        // Fallback anahtar kelimeler
        if (!skipInferred) {
          if (skipSourceNorm.includes('iade')) skipInferred = 'İade';
          else if (skipSourceNorm.includes('tahakkuk')) skipInferred = 'Tahakkuk';
          else if (skipSourceNorm.includes('iptal')) skipInferred = 'İptal';
          else if (skipSourceNorm.includes('tecdit')) skipInferred = 'Tecdit';
        }
        if (skipInferred) {
          const skipInferredNorm = normalizeText(skipInferred);
          const skipInferredIsPolice = isDefinitelyPolice(skipInferredNorm);
          if (!skipInferredIsPolice) {
            skipDocumentType = 'Zeyil';
            skipZeyilType = skipInferred;
            existingData.police_zeyil_adi = skipInferred;
          }
        }
      }

      const updatePayload = {
        extracted_data: existingData,
        extraction_status: statusInfo.status,
        extraction_error: statusInfo.error,
        document_type: skipDocumentType,
        zeyil_type: skipZeyilType
      };
      if (statusInfo.used_template_number) updatePayload.used_template_number = statusInfo.used_template_number;

      await base44.asServiceRole.entities.PolicyRecord.update(record_id, updatePayload);
      await processNextPendingRecord(base44, record_id);

      return Response.json({
        success: true,
        skipped: true,
        extracted_data: existingData,
        message: 'Eksik alan bulunmadı, mevcut veriler korundu.'
      });
    }

    // Öncelik sırası: Frontend input > Poliçe kaydı > Şablon
    let finalAiPrompt = (ai_prompt && ai_prompt.trim()) || record.ai_prompt || (matchedTemplate?.ai_prompt);

    // Build JSON schema for extraction
    const properties = {};
    for (const field of missingFields) {
      let fieldDesc = field.extraction_hint || field.label;
      // AI notunu tüm alanların description'ına ekle
      if (finalAiPrompt) {
        fieldDesc += ` | ÖNEMLİ: ${finalAiPrompt}`;
      }
      let fieldSchema = { description: fieldDesc };
      if (field.type === 'number' || field.type === 'currency') {
        fieldSchema.type = 'number';
      } else {
        fieldSchema.type = 'string';
      }
      properties[field.key] = fieldSchema;
    }
    
    if (matchedTemplate?.ai_prompt && !ai_prompt && !record.ai_prompt) {
      console.log('[TEMPLATE AI PROMPT] Şablondan AI notu kullanılıyor:', matchedTemplate.template_number);
    }

    const fieldDescriptions = missingFields.map(f => {
      const typeDesc = f.type === 'currency'
        ? 'Para birimi olarak sadece sayısal değer (örn: 15000.50, poliçede tutar eksi ise veya referansta eksi istenmişse -15000.50)'
        : f.type === 'number'
        ? 'Sayısal değer'
        : f.type === 'date'
        ? 'Tarih YYYY-MM-DD formatında'
        : 'Metin olarak';
      let hint = f.extraction_hint || '';
      if (f.key === 'police_no') {
        hint = 'Poliçe, Yenileme, Zeyil veya Ürün No alanlarından herhangi biri olabilir';
      }
      // police_zeyil_adi için seçenekleri ve özel notu ekle
      if (f.key === 'police_zeyil_adi' && finalAiPrompt) {
        hint = `Belgede poliçe/zeyil alanında ne yazıyorsa aynen çıkar. Öncelikli not: ${finalAiPrompt}. Emin değilsen null döndür, varsayılan olarak Poliçe seçme.`;
      } else if (f.key === 'police_zeyil_adi') {
        hint = 'Belgede poliçe/zeyil alanında ne yazıyorsa aynen çıkar. Liste dışı bir değer de olabilir. Emin değilsen null döndür, varsayılan olarak Poliçe seçme.';
      }
      return `- ${f.label} (key: "${f.key}"): ${typeDesc}${hint ? ' | ' + hint : ''}`;
    }).join('\n');

    // Always add description field if not already present
    const hasDescriptionField = missingFields.some(f => f.key === 'description');
    const currencyAndDescFields = [];
    if (!hasDescriptionField && !hasMeaningfulValue(getExistingFieldValue(existingData, 'description'))) {
      currencyAndDescFields.push('- description (key: "description"): Poliçe belgesinin başlığı / ürün adı. Örn: "Doğa Konut Paket Sigortası", "Trafik Sigortası", "Kasko Sigortası". Belgenin üst kısmında veya başlık alanında yazan poliçe türü/ürün adını aynen al. KESİNLİKLE boş bırakma.');
    }

    const currencyDescriptions = [];
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'para_birimi'))) {
      currencyDescriptions.push('- para_birimi (key: "para_birimi"): Poliçenin para birimi (TRY, EUR, USD vb.). Eğer açıkça belirtilmemişse TRY yaz.');
    }
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'kur'))) {
      currencyDescriptions.push('- kur (key: "kur"): Poliçede yazılı döviz kuru (sayısal değer). Örn: "1 EUR = 38.50 TL" ise 38.50 yaz. TRY ise 1 yaz. Ödeme planı tablosunda veya poliçe detaylarında bulunabilir.');
    }

    // Şablon referans bilgisini oluştur (matchedTemplate zaten yukarıda bulundu, tekrar aramaya gerek yok)
    let referenceInfo = '';
    if (matchedTemplate && matchedTemplate.extracted_data) {
      const PERSONAL_DATA_KEYS = new Set([
        'adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı',
        'police_no', 'policeno', 'yenileme_no', 'zeyil_no', 'ürün_no', 'yenileme', 'zeyil', 'ürünno', 'urun_no', 'urunno',
        'plaka', 'arac_plaka', 'araç_plaka',
        'prim', 'brüt_prim', 'brut_prim', 'prim_tutarı',
        'tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi',
        'baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi',
        'bitis_tarihi', 'bitiş_tarihi',
        'para_birimi', 'kur'
      ]);

      const structuralData = {};
      for (const [key, value] of Object.entries(matchedTemplate.extracted_data)) {
        if (PERSONAL_DATA_KEYS.has(key)) {
          structuralData[key] = typeof value === 'number' ? '(sayısal değer)' : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? '(YYYY-MM-DD tarih)' : '(metin)';
        } else {
          structuralData[key] = value;
        }
      }
      referenceInfo = `\n\nREFERANS ŞABLON FORMAT BİLGİSİ (Sadece alan yapısını ve formatı rehber al. Kişisel verileri KESİNLİKLE bu şablondan kopyalama, HER ZAMAN işlediğin PDF'den çıkar):\n`;
      referenceInfo += `\n${JSON.stringify(structuralData, null, 2)}\n\n`;

      if (matchedTemplate.ai_prompt && !finalAiPrompt) {
        console.log('[TEMPLATE AI PROMPT] Şablondan AI notu kullanılıyor:', matchedTemplate.template_number);
      }

      if (matchedTemplate.template_number) {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          used_template_number: matchedTemplate.template_number
        })).catch(() => {});
      }
    }

    const customNote = finalAiPrompt ? `\n\n⚠️ BU POLİÇE İÇİN ÖZEL TALİMAT (öncelikli uygula):\n${finalAiPrompt}` : '';

    const prompt = `Sigorta poliçesi PDF'inden sadece eksik alanları çıkar:\n\n${[fieldDescriptions, ...currencyAndDescFields, ...currencyDescriptions].filter(Boolean).join('\n')}${referenceInfo}${customNote}\n\nKurallar:\n- Sadece listelenen alanları döndür\n- Tutarlarda sadece sayısal değer ver\n- Tarihler YYYY-MM-DD olsun\n- Bulamazsan null döndür\n- Yorum ekleme, sadece JSON dön\n- ⚠️ KRİTİK: Sigortalı adı, poliçe numarası, plaka, prim tutarları ve tarihler gibi kişisel/poliçeye özel veriler KESİNLİKLE referans şablondan kopyalanmamalı. Bu değerler SADECE işlediğin PDF belgesinden çıkarılmalıdır.
- ⚠️ KRİTİK: Kişisel verileri (isim, soyisim, plaka, TC kimlik no vb.) KESİNLİKLE maskeleme, sansürleme veya yıldız (*) ile gizleme. PDF'de ne yazıyorsa AYNEN ve TAM olarak döndür. Örn: "GÜLHANIM KARABEY" doğru, "GÜL**NİM KAR*BEY" yanlış.
- ⚠️ KRİTİK: PDF'den okunan metinlerdeki bozuk veya okunamayan/boşluk olarak gelen karakterleri (?, Ä, Ã, ▯, Ö yerine Z gelmesi, harf yerine boşluk olması vb.) bağlama göre doğru Türkçe harflerle (ş, ğ, ü, ö, ı, ç, İ, Ş, Ğ, Ü, Ö, Ç) KESİNLİKLE DÜZELT. Örn: "SEVİM ZDEMİR" kelimesini "SEVİM ÖZDEMİR", "ARA LARI" kelimesini "ARAÇLARI", "POLİ ESİ" kelimesini "POLİÇESİ" olarak; "GENIÖLETİLMİÖ ▯▯▯▯" veya "GENİLETİLMİŞ" metnini "GENİŞLETİLMİŞ ÇEVRE DOSTU KASKO" gibi mantıksal bağlama göre tamir et. PDF encoding sorunlarında "▯" (dikdörtgen kutu) veya anlamsız karakterler görüyorsan, poliçenin Sompo veya başka bir şirket oluşuna, yanındaki kelimelere bakarak cümlenin aslını (örneğin "GENİŞLETİLMİŞ ÇEVRE DOSTU KASKO SİGORTA POLİÇESİ") bularak KESİNLİKLE düzeltilmiş halini yaz. Özelllikle "Ç" ve "Ş" harflerinin PDF'den okunamayıp boşluk veya ▯ geldiği durumlara ÇOK DİKKAT ET.`;

    const responseProperties = { ...properties };
    const ZEYIL_OPTIONS = ['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği', 'Satış'];

    const zeyilDescription = finalAiPrompt
      ? `🔴 ÖNEMLİ: Belge türü için öncelikli not: "${finalAiPrompt}". Sadece belgede açıkça yazan poliçe/zeyil türünü döndür. Eğer belgede zeyil, ek belge, değişiklik, iptal, tecdit, tahakkuk, iade, satış, daini mürtein değişikliği gibi bir ifade varsa bunu "Poliçe" yapma. Normal ana poliçe ise sadece o zaman "Poliçe" yaz. Belgede hangi ifade geçiyorsa kısa ve net şekilde onu döndür.`
      : `Sadece belgede açıkça yazan poliçe/zeyil türünü döndür. Normal ana poliçe ise "Poliçe" yaz. Eğer belgede zeyil, ek belge, değişiklik, iptal, tecdit, tahakkuk, iade, satış, daini mürtein değişikliği, plaka değişikliği, adres değişikliği, bedel değişikliği gibi ifadeler varsa asla "Poliçe" yazma; belgede geçen türe uygun değeri döndür. Liste örnekleri: ${ZEYIL_OPTIONS.join(', ')}. Belgede hangi ifade geçiyorsa kısa ve net şekilde onu döndür.`;
    responseProperties.police_zeyil_adi = {
      type: 'string',
      description: zeyilDescription
    };
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'para_birimi'))) {
      responseProperties.para_birimi = { type: 'string', description: 'Para birimi kodu (TRY, EUR, USD vb.)' };
    }
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'kur'))) {
      responseProperties.kur = { type: 'number', description: 'Döviz kuru (TRY için 1)' };
    }
    if (!hasDescriptionField && !hasMeaningfulValue(getExistingFieldValue(existingData, 'description'))) {
      responseProperties.description = { type: 'string', description: 'Başlık alanında gerçekten yazan metin; başlıkta olmayan hiçbir ek ibare eklenmez' };
    }

    // AI Insights alanlarını standart akışa da ekle — her madde için { text, quote } yapısı
    const stdInsightItemSchema = {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Türkçe özet/yorum (kullanıcıya gösterilecek metin)' },
        quote: { type: 'string', description: 'PDF\'te BİREBİR geçen 3-15 kelimelik kısa bir cümle veya ifade. Bu metni PDF\'te Ctrl+F ile aratınca BULUNABİLİR olmalı. Kelime kelime PDF\'ten kopyala — özetleme yapma. Eğer maddenin PDF\'te birebir karşılığı yoksa boş string döndür.' }
      },
      required: ['text']
    };
    responseProperties._ai_warnings = { type: 'array', items: stdInsightItemSchema, description: 'Poliçedeki uyarılar. Her madde için PDF\'ten birebir kısa bir alıntı (quote) ekle.' };
    responseProperties._ai_info = { type: 'array', items: stdInsightItemSchema, description: 'Bilgilendirme. Her madde için PDF\'ten birebir kısa bir alıntı (quote) ekle.' };
    responseProperties._ai_ok = { type: 'array', items: stdInsightItemSchema, description: 'Olumlu bulgular. Her madde için PDF\'ten birebir kısa bir alıntı (quote) ekle.' };

    console.log('[SCHEMA] Extracted fields:', Object.keys(properties).length, 'Properties:', Object.keys(responseProperties).length);

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [file_url],
      model: 'gemini_3_flash', // GPT'ye göre ~3-4 kat daha hızlıdır
      response_json_schema: {
        type: 'object',
        properties: responseProperties
      }
    });

    // Fix Turkish encoding issues from PDF extraction
    const fixedResult = fixTurkishEncodingDeep(result);
    console.log('[LLM RESULT]', JSON.stringify(fixedResult));
    
    if (!fixedResult || Object.keys(fixedResult).length === 0) {
      console.error('[LLM ERROR] Yanıt boş veya undefined:', result);
      throw new Error('LLM veri çıkaramadı - boş yanıt döndü');
    }

    // AI Insights'ı ayır
    const stdAiInsights = {
      warnings: fixedResult._ai_warnings || [],
      info: fixedResult._ai_info || [],
      ok: fixedResult._ai_ok || [],
      muafiyet: fixedResult.muafiyet || existingData.muafiyet || '',
      ozel_sartlar: fixedResult.ozel_sartlar || existingData.ozel_sartlar || '',
      teminatlar: fixedResult.teminatlar || existingData.teminatlar || ''
    };
    delete fixedResult._ai_warnings;
    delete fixedResult._ai_info;
    delete fixedResult._ai_ok;

    const mergedData = {
      ...existingData,
      ...fixedResult,
      _ai_insights: stdAiInsights
    };
    
    console.log('[MERGED DATA]', JSON.stringify(mergedData));
    
    if (!mergedData || Object.keys(mergedData).length === 0) {
      console.error('[MERGE ERROR] Merge sonrası veri hala boş');
    }

    const normalizedData = normalizeExistingExtractedData(mergedData);

    // Satış ve İptal zeyillerinde özel kurallar
    // Frontend'den gelen değer varsa (yeniden sorgulama sırasında) bunu kullan
    if (police_zeyil_adi && police_zeyil_adi.trim()) {
      normalizedData.police_zeyil_adi = police_zeyil_adi.trim();
    }

    const zeyilSourceText = [
      normalizedData.police_zeyil_adi,
      normalizedData.zeyil_konusu,
      normalizedData.description,
      detectionResult?.document_title,
      finalAiPrompt
    ].map(v => String(v || '')).join(' ');

    const zeyilSourceNorm = normalizeText(zeyilSourceText);

    // zeyil_konusu varsa ve police_zeyil_adi "Poliçe" ise, zeyil_konusu'na bak ve gerekirse düzelt
    const zeyilKonusuNorm = normalizeText(normalizedData.zeyil_konusu);
    if (isDefinitelyPolice(normalizeText(normalizedData.police_zeyil_adi))) {
      // zeyil_konusu dolu ise bu zeyildir, "Poliçe" yanlış
      if (zeyilKonusuNorm && zeyilKonusuNorm.length > 2 && !isDefinitelyPolice(zeyilKonusuNorm)) {
        normalizedData.police_zeyil_adi = null; // inferZeyilType'a bırak
      } else if (!/poli[cç]e/i.test(zeyilSourceText) || /zeyil|iptal|degisiklik|değişiklik|tecdit|tahakkuk|iade|daini|murtein|satis|satış/.test(zeyilSourceText)) {
        normalizedData.police_zeyil_adi = null;
      }
    }

    let zeyilAdiNorm = normalizeText(normalizedData.police_zeyil_adi);
    const descNorm = normalizeText(normalizedData.description);
    const typeNameNorm = normalizeText(policyType?.name);

    const inferZeyilType = () => {
      // Önce özel durumlar (birden fazla kelime kombinasyonu gerektiren)
      if (zeyilSourceNorm.includes('sigortalinindegismesinedeniyleiptal') || zeyilSourceNorm.includes('devirdendolayifesih') || zeyilSourceNorm.includes('satis')) return 'Satış';
      if ((zeyilSourceNorm.includes('dain') && zeyilSourceNorm.includes('murtein')) || (zeyilSourceNorm.includes('menfaatbilgisi') && zeyilSourceNorm.includes('degis'))) {
        return Object.keys(zeyilTypeGroups).find(k => { const kn = normalizeText(k); return kn.includes('dain') && kn.includes('murtein'); }) || 'Daini Mürtein Değişikliği';
      }

      // Dinamik eşleştirme: zeyilTypeGroups'taki tüm ana türleri ve alias'larını kontrol et
      // Bu sayede yeni zeyil türü tanımlandığında kod değişikliği gerekmez
      for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
        const mainTypeNorm = normalizeText(mainType);
        // Ana tür adını kontrol et (boşluklar/özel karakterler kaldırılmış haliyle)
        if (mainTypeNorm && mainTypeNorm !== 'police' && mainTypeNorm !== 'poliçe' && zeyilSourceNorm.includes(mainTypeNorm)) {
          return mainType;
        }
        // Alias'ları kontrol et
        for (const alias of (aliases || [])) {
          const aliasNorm = normalizeText(alias);
          if (aliasNorm && zeyilSourceNorm.includes(aliasNorm)) {
            return mainType;
          }
        }
      }

      // Fallback: temel anahtar kelimeler (zeyilTypeGroups'ta tanımlı değilse)
      if (zeyilSourceNorm.includes('iade')) return 'İade';
      if (zeyilSourceNorm.includes('tahakkuk')) return 'Tahakkuk';
      if (zeyilSourceNorm.includes('iptal')) return 'İptal';
      if (zeyilSourceNorm.includes('tecdit')) return 'Tecdit';
      // "zeyil" ve "police" gibi genel değerleri döndürme — bunlar spesifik tür değil
      if (isDefinitelyPolice(zeyilSourceNorm)) return 'Poliçe';
      return null;
    };

    const inferredZeyilType = inferZeyilType();
    
    // Önce mevcut police_zeyil_adi'yi resolveMappedZeyilType ile eşleştirmeye çalış
    const mappedZeyilType = resolveMappedZeyilType(normalizedData.police_zeyil_adi, zeyilTypeGroups);
    
    const inferredIsSpecific = inferredZeyilType && normalizeText(inferredZeyilType) !== 'police' && normalizeText(inferredZeyilType) !== 'zeyil';
    const mappedIsSpecific = mappedZeyilType && normalizeText(mappedZeyilType) !== 'police' && normalizeText(mappedZeyilType) !== 'zeyil';

    if (mappedIsSpecific) {
      // Doğrudan eşleşme bulundu (ör: "Bilgi Değişikliği" → ana tür)
      normalizedData.police_zeyil_adi = mappedZeyilType;
      zeyilAdiNorm = normalizeText(mappedZeyilType);
    } else if (inferredIsSpecific) {
      // Doğrudan eşleşme yok ama inferZeyilType kaynaklardan (zeyil_konusu, description vb.) spesifik bir tür çıkardı
      normalizedData.police_zeyil_adi = inferredZeyilType;
      zeyilAdiNorm = normalizeText(inferredZeyilType);
    } else if (!zeyilAdiNorm || zeyilAdiNorm === 'police' || zeyilAdiNorm === 'zeyil') {
      // Hiçbir eşleşme yoksa ve mevcut değer boş/Poliçe ise, inferredZeyilType'ı kullan (Poliçe dahil)
      if (inferredZeyilType) {
        normalizedData.police_zeyil_adi = inferredZeyilType;
        zeyilAdiNorm = normalizeText(inferredZeyilType);
      }
    }
    
    // Satış mantığı sadece araç sigortalarında (Trafik, Kasko vb.) geçerli olsun
    const isAracSigortasi = typeNameNorm.includes('trafik') || typeNameNorm.includes('kasko') || typeNameNorm.includes('arac') || typeNameNorm.includes('motorlu');
    
    const isSatis = isAracSigortasi && (
                    zeyilAdiNorm.includes('satis') || 
                    descNorm.includes('sigortalinindegismesinedeniyleiptal') || 
                    descNorm.includes('devirdendolayifesih') ||
                    descNorm.includes('satis')
    );

    if (isSatis) {
      normalizedData.police_zeyil_adi = 'Satış';
      
      // Satışlarda başlangıç tarihi tanzim tarihi olacak
      const tanzim = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
      if (hasMeaningfulValue(tanzim)) {
        normalizedData.tanzim_tarihi = tanzim;
        normalizedData.baslangic_tarihi = tanzim;
        normalizedData['başlangıç_tarihi'] = tanzim;
      }
      
      // Primler eksi olacak
      ['prim', 'brüt_prim', 'prim_tutarı'].forEach(pk => {
        if (normalizedData[pk] && typeof normalizedData[pk] === 'number' && normalizedData[pk] > 0) {
          normalizedData[pk] = -Math.abs(normalizedData[pk]);
        }
      });
    } else {
      const primFieldKeys = ['prim', 'brüt_prim', 'prim_tutarı'];
      const zeyilDecisionText = [
        normalizedData.police_zeyil_adi,
        normalizedData.zeyil_konusu,
        normalizedData.description,
        detectionResult?.document_title,
        finalAiPrompt
      ].map(v => String(v || '').toLocaleLowerCase('tr-TR')).join(' ');

      const hasIade = zeyilDecisionText.includes('iade');
      const hasTahakkuk = zeyilDecisionText.includes('tahakkuk');
      const hasIptal = zeyilAdiNorm.includes('iptal') || descNorm.includes('iptal');
      const hasDainiMurteinDegisikligi = zeyilDecisionText.includes('daini') && zeyilDecisionText.includes('mürtein') && zeyilDecisionText.includes('değiş');

      if (hasDainiMurteinDegisikligi) {
        primFieldKeys.forEach(pk => {
          if (normalizedData[pk] !== null && normalizedData[pk] !== undefined && normalizedData[pk] !== '') {
            normalizedData[pk] = 0;
          }
        });
      } else if (hasIade || hasIptal) {
        primFieldKeys.forEach(pk => {
          if (normalizedData[pk] && typeof normalizedData[pk] === 'number' && normalizedData[pk] > 0) {
            normalizedData[pk] = -Math.abs(normalizedData[pk]);
          }
        });
      } else if (hasTahakkuk) {
        primFieldKeys.forEach(pk => {
          if (normalizedData[pk] && typeof normalizedData[pk] === 'number') {
            normalizedData[pk] = Math.abs(normalizedData[pk]);
          }
        });
      }
    }

    // Allianz sağlık poliçelerinde tanzim tarihini başlangıç tarihi olarak kullan (normalize sonrası)
    if (isAllianzSaglik) {
      const tanzim = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
      if (hasMeaningfulValue(tanzim)) {
        normalizedData.tanzim_tarihi = tanzim;
        normalizedData.baslangic_tarihi = tanzim;
        normalizedData['başlangıç_tarihi'] = tanzim;
      }
    }

    // Zeyil/ilave poliçelerde başlangıç tarihini tanzim tarihinden çek
    // "Poliçe" türü olmayan (İptal, Plaka Değişikliği vb.) tüm zeyillerde otomatik uygulanır
    const isNotMainPolicy = normalizedData.police_zeyil_adi && 
      normalizedData.police_zeyil_adi.toLocaleLowerCase('tr-TR') !== 'poliçe' &&
      normalizedData.police_zeyil_adi.toLocaleLowerCase('tr-TR') !== 'police';

    if (isNotMainPolicy) {
      const tanzim = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
      if (hasMeaningfulValue(tanzim)) {
        normalizedData.tanzim_tarihi = tanzim;
        normalizedData.baslangic_tarihi = tanzim;
        normalizedData['başlangıç_tarihi'] = tanzim;
      }
    }

    // Tanzim tarihi bulunamadıysa başlangıç tarihinden kopyala (fallback)
    const tanzimValue = normalizedData['tanzim_tarihi'] || normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
    const baslangicValue = normalizedData['baslangic_tarihi'] || normalizedData['başlangıç_tarihi'] || normalizedData['baslangıç_tarihi'];
    if (!hasMeaningfulValue(tanzimValue) && hasMeaningfulValue(baslangicValue)) {
      normalizedData['tanzim_tarihi'] = baslangicValue;
      console.log('[FALLBACK] Tanzim tarihi boş, başlangıç tarihinden kopyalandı:', baslangicValue);
    }

    // Stale check sadece rerun'da gerekli — gereksiz API çağrısını engelle
    if (rerun_batch_id) {
      const latestCheck = await getPolicyRecord(base44, record_id);
      if (isStaleRerun(latestCheck, rerun_batch_id)) {
        return Response.json({ skipped: true, stale: true, record_id, message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.' });
      }
    }
    const latestRecordBeforeComplete = record;

    // Yenileme No varsa belge ana poliçedir (yenilenmiş poliçe), zeyil değil
    if (normalizedData._had_yenileme_no) {
      normalizedData.police_zeyil_adi = 'Poliçe';
      if (String(normalizedData.zeyil_no).trim() !== '0') {
        delete normalizedData.zeyil_no;
      }
      console.log('[YENILEME] Yenileme No mevcut → belge "Poliçe" olarak işaretlendi');
    }
    delete normalizedData._had_yenileme_no;

    const zeyilNoVal = String(normalizedData.zeyil_no || '').trim();
    if (zeyilNoVal === '0') {
      normalizedData.police_zeyil_adi = 'Poliçe';
      // Zeyil_no = 0 ana poliçelerde geçerlidir, silmiyoruz.
      console.log('[ZEYIL NO = 0] Zeyil No 0 bulundu → belge "Poliçe" olarak işaretlendi');
    } else {
      const currentPoliceZeyilNorm = normalizeText(normalizedData.police_zeyil_adi);
      const isCurrentlyMarkedAsZeyil = normalizedData.police_zeyil_adi && !isDefinitelyPolice(currentPoliceZeyilNorm);
      
      if (isCurrentlyMarkedAsZeyil && zeyilNoVal === '') {
        delete normalizedData.zeyil_no;
        console.log('[ZEYIL VALIDATION] Belge zeyil ama zeyil_no boş → zeyil_no silindi, failed olacak');
      }
    }

    // police_zeyil_adi hâlâ null ise fallback: "Poliçe" ata (belge türünün boş kalmasını engelle)
    if (!hasMeaningfulValue(normalizedData.police_zeyil_adi)) {
      normalizedData.police_zeyil_adi = 'Poliçe';
      normalizedData._auto_assigned_document_type = true;
      console.log('[FALLBACK] police_zeyil_adi boş kaldı, varsayılan olarak "Poliçe" atandı');
    }

    const finalMappedZeyilType = resolveMappedZeyilType(normalizedData.police_zeyil_adi, zeyilTypeGroups);
    const finalZeyilValue = finalMappedZeyilType || normalizedData.police_zeyil_adi;
    const normalizedZeyilValue = normalizeText(finalZeyilValue);
    const isPoliceDocument = isDefinitelyPolice(normalizedZeyilValue);
    const derivedDocumentType = isPoliceDocument ? 'Poliçe' : (finalZeyilValue ? 'Zeyil' : null);
    const derivedZeyilType = derivedDocumentType === 'Zeyil' ? finalZeyilValue : null;

    // Döviz kuru kontrolü: TRY dışı para birimi + kur 1 veya null → güncel kuru çek
    const stdCurrency = String(normalizedData.para_birimi || '').toUpperCase();
    const stdKur = normalizedData.kur;
    if (stdCurrency && stdCurrency !== 'TRY' && (!stdKur || stdKur === 1)) {
      const fetchedRate = await fetchExchangeRate(base44, stdCurrency);
      if (fetchedRate) {
        normalizedData.kur = fetchedRate;
      }
    }

    // Şablondan gelen prim_sign bilgisi varsa zorla uygula; tanımlanmamışsa PDF'den gelen değer korunur
    const effectivePrimSign = matchedTemplate?.prim_sign || null;
    if (effectivePrimSign) {
      const primFieldKeys = ['prim', 'brüt_prim', 'prim_tutarı'];
      primFieldKeys.forEach(pk => {
        if (normalizedData[pk] != null && normalizedData[pk] !== '' && typeof normalizedData[pk] === 'number') {
          if (effectivePrimSign === 'zero') {
            normalizedData[pk] = 0;
          } else if (effectivePrimSign === 'minus') {
            normalizedData[pk] = -Math.abs(normalizedData[pk]);
          } else if (effectivePrimSign === 'plus') {
            normalizedData[pk] = Math.abs(normalizedData[pk]);
          }
        }
      });
    }

    let finalPolicyTypeName = policyType.name;

    // Şablonları bir kez çek, determineFinalStatus'a geç (tekrar API çağrısı engellendi)
    const finalCompanyId = company?.id || latestRecordBeforeComplete.company_id;
    const finalTemplates = finalCompanyId ? await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ company_id: finalCompanyId }, null, 100)).catch(() => []) : [];
    const statusInfo = await determineFinalStatus(base44, latestRecordBeforeComplete, finalCompanyId, company?.name || latestRecordBeforeComplete.company_name, normalizedData, null, finalPolicyTypeName, finalTemplates);

    const updateFinalPayload = {
      extracted_data: normalizedData,
      document_type: derivedDocumentType,
      zeyil_type: derivedZeyilType,
      policy_type_name: finalPolicyTypeName,
      extraction_status: statusInfo.status,
      extraction_error: statusInfo.error
    };
    if (statusInfo.used_template_number) updateFinalPayload.used_template_number = statusInfo.used_template_number;

    await base44.asServiceRole.entities.PolicyRecord.update(record_id, updateFinalPayload);

    // Duplicate kontrolü: aynı poliçe no + zeyil no + şirket kombinasyonu
    const branchIdForDupCheck = record.branch_id;
    await removeDuplicateByPolicyNo(base44, record_id, normalizedData, branchIdForDupCheck, finalCompanyId);

    await processNextPendingRecord(base44, record_id);

    return Response.json({ success: true, extracted_data: normalizedData });
    });

  } catch (error) {
    console.error('Extraction error:', error.message);
    if (record_id) {
      let shouldUpdateFailure = true;

      if (rerun_batch_id) {
        const latestRecordOnError = await getPolicyRecord(base44, record_id).catch(() => null);
        shouldUpdateFailure = latestRecordOnError?.rerun_batch_id === rerun_batch_id;
      }

      if (shouldUpdateFailure) {
        const isTemporaryError = isTemporaryExtractionError(error.message);
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extraction_status: isTemporaryError ? 'pending' : 'failed',
          extraction_error: isTemporaryError ? 'Sistem yoğun, otomatik olarak tekrar denenecek.' : error.message
        })).catch(() => {});
        await processNextPendingRecord(base44, record_id).catch(() => {});
      }
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});