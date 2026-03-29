import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'Poliçe/Zeyil Adı', type: 'text', extraction_hint: 'Bu belge normal bir poliçe mi, yoksa zeyilname/ek belge mi? Eğer normal poliçe ise "Poliçe" yaz. Eğer iptal zeyilnamesi veya iptal ek belgesi ise "İptal" yaz. Eğer plaka değişikliği zeyilnamesi/ek belgesi ise "Plaka Değişikliği" yaz. Eğer adres değişikliği ise "Adres Değişikliği" yaz. Eğer bedel artışı/tenzili ise "Bedel Değişikliği" yaz. Diğer zeyilname veya ek belge türleri için ne tür bir zeyilname/ek belge olduğunu kısaca yaz (örn: "Vade Değişikliği", "Tecdit", "Sigortalı Değişikliği" vb.). Belgede "zeyilname", "zeyil", "ek belge", "tadilat" gibi ifadeler varsa bu bir zeyilnamedir, yoksa normal poliçedir.', is_required: false },
  { key: 'baslangic_tarihi', label: 'Başlangıç Tarihi', type: 'date', extraction_hint: 'Poliçenin başlangıç tarihi', is_required: false },
  { key: 'düzenleme_tarihi', label: 'Düzenleme Tarihi', type: 'date', extraction_hint: 'Poliçenin düzenlenme/tanzim tarihi. "... tarihinde düzenlenmiştir" gibi ifadelerde geçen tarih', is_required: false },
  { key: 'adi_soyadi', label: 'Adı Soyadı', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
  { key: 'sigortali_adi', label: 'Sigortalı Adı', type: 'text', extraction_hint: 'Sigortalının adı', is_required: false },
  { key: 'police_no', label: 'Poliçe No', type: 'text', extraction_hint: 'Poliçe numarası', is_required: false },
  { key: 'plaka', label: 'Plaka', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'arac_plaka', label: 'Araç Plakası', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'prim', label: 'Prim', type: 'currency', extraction_hint: 'Sigorta primi', is_required: false },
  { key: 'brüt_prim', label: 'Brüt Prim', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false },
  { key: 'prim_tutarı', label: 'Prim Tutarı', type: 'currency', extraction_hint: 'Sigorta primi tutarı', is_required: false }
];

const POLICY_NUMBER_KEYS = ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];
const FIELD_EQUIVALENTS = {
  police_no: POLICY_NUMBER_KEYS,
  plaka: ['plaka', 'arac_plaka', 'araç_plaka'],
  arac_plaka: ['plaka', 'arac_plaka', 'araç_plaka'],
  adi_soyadi: ['adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı'],
  sigortali_adi: ['adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı'],
  baslangic_tarihi: ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi'],
  'başlangıç_tarihi': ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi']
};

const hasMeaningfulValue = (value) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim() !== '';
  return true;
};

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const normalizeFieldKey = (value = '') => normalizeText(value);

const REFERENCE_CACHE_TTL = 5 * 60 * 1000;
const referenceCache = {
  expiresAt: 0,
  companies: null,
  policyTypes: null
};

const MAX_CONCURRENT_EXTRACTIONS = 5;

const getReferenceData = async (base44, forceRefresh = false) => {
  const now = Date.now();

  if (!forceRefresh && referenceCache.companies && referenceCache.policyTypes && referenceCache.expiresAt > now) {
    return {
      companies: referenceCache.companies,
      policyTypes: referenceCache.policyTypes
    };
  }

  const [companies, policyTypes] = await Promise.all([
    withRateLimitRetry(() => base44.asServiceRole.entities.Company.list()),
    withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.list())
  ]);

  referenceCache.companies = companies || [];
  referenceCache.policyTypes = policyTypes || [];
  referenceCache.expiresAt = now + REFERENCE_CACHE_TTL;

  return {
    companies: referenceCache.companies,
    policyTypes: referenceCache.policyTypes
  };
};

const getExistingFieldValue = (data = {}, key) => {
  const candidates = new Set([key, ...(FIELD_EQUIVALENTS[key] || [])]);
  const normalizedCandidates = new Set([...candidates].map(normalizeFieldKey));

  for (const [existingKey, existingValue] of Object.entries(data)) {
    if (!hasMeaningfulValue(existingValue)) continue;
    if (candidates.has(existingKey) || normalizedCandidates.has(normalizeFieldKey(existingKey))) {
      return existingValue;
    }
  }

  return undefined;
};

const normalizeExistingExtractedData = (data = {}) => {
  const normalized = { ...data };
  const policeNoValue = getExistingFieldValue(normalized, 'police_no');
  const baslangicTarihiValue = getExistingFieldValue(normalized, 'baslangic_tarihi');
  const plakaValue = getExistingFieldValue(normalized, 'plaka');
  const sigortaliValue = getExistingFieldValue(normalized, 'sigortali_adi');
  const adiSoyadiValue = getExistingFieldValue(normalized, 'adi_soyadi');

  POLICY_NUMBER_KEYS.forEach((key) => {
    if (key !== 'police_no') delete normalized[key];
  });

  if (hasMeaningfulValue(policeNoValue)) normalized.police_no = policeNoValue;
  if (hasMeaningfulValue(baslangicTarihiValue)) normalized.baslangic_tarihi = baslangicTarihiValue;
  if (hasMeaningfulValue(plakaValue)) {
    normalized.plaka = plakaValue;
    normalized.arac_plaka = plakaValue;
  }
  if (hasMeaningfulValue(adiSoyadiValue)) normalized.adi_soyadi = adiSoyadiValue;
  if (hasMeaningfulValue(sigortaliValue || adiSoyadiValue)) normalized.sigortali_adi = sigortaliValue || adiSoyadiValue;

  return normalized;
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

const withRateLimitRetry = async (operation, maxAttempts = 4) => {
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(600 * (attempt + 1));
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

const processNextPendingRecord = async (base44, currentRecordId) => {
  const processingRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 20)).catch(() => []);
  const availableSlots = Math.max(0, MAX_CONCURRENT_EXTRACTIONS - processingRecords.length);

  if (availableSlots === 0) return;

  const pendingRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, 'created_date', 20)).catch(() => []);
  const nextRecords = pendingRecords
    .filter(record => record.id !== currentRecordId && record.file_url)
    .slice(0, availableSlots);

  if (nextRecords.length === 0) return;

  await wait(100);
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

  const { record_id, file_url, internal_secret, rerun_batch_id, force_extract } = body;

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
      return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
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

    // If policy_type_id is already set, use it. Otherwise, auto-detect from PDF.
    if (record.policy_type_id) {
      const referenceData = await getReferenceData(base44);
      const cachedPolicyTypes = Array.isArray(referenceData.policyTypes) ? referenceData.policyTypes : [];
      policyType = cachedPolicyTypes.find(item => item.id === record.policy_type_id);

      if (!policyType) {
        const policyTypes = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.filter({ id: record.policy_type_id }, null, 1));
        if (!policyTypes || policyTypes.length === 0) {
          throw new Error(`Poliçe türü bulunamadı (ID: ${record.policy_type_id}). Lütfen kaydı silin ve yeniden yükleyin.`);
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
      // Auto-detect company and policy type from PDF
      const referenceData = await getReferenceData(base44);
      const companies = Array.isArray(referenceData.companies) ? referenceData.companies : [];
      const allPolicyTypes = Array.isArray(referenceData.policyTypes) ? referenceData.policyTypes : [];
      
      // Build indexed lists for LLM to pick by ID (avoids string matching issues)
      const companiesIndexed = companies.map((c, i) => ({ idx: i + 1, id: c.id, name: c.name }));
      const typesIndexed = allPolicyTypes.map((t, i) => ({ idx: i + 1, id: t.id, name: t.name, company_id: t.company_id }));

      const companiesList = companiesIndexed.map(c => `${c.idx}. [ID:${c.id}] ${c.name}`).join('\n');
      const typesList = typesIndexed.map(t => `${t.idx}. [ID:${t.id}] ${t.name}`).join('\n');

      const detectionPrompt = `Bu bir sigorta poliçesi PDF belgesidir.

GÖREV:
1. Bu poliçeyi düzenleyen sigorta şirketini belirle ve aşağıdaki LİSTEDEN eşleşeni seç. Eşleşen varsa o kaydın ID'sini döndür. Yoksa şirket adını yaz.
2. Bu poliçenin türünü belirle ve aşağıdaki LİSTEDEN en yakın anlamsal eşleşeni seç. 
3. Poliçenin tam adını/başlığını (örn: "KARAYOLLARI MOTORLU ARAÇLAR ZORUNLU MALİ SORUMLULUK KATILIM SİGORTA POLİÇESİ") birebir aslına uygun şekilde çıkar.

ÖNEMLİ KURALLAR:
- Aynı anlama gelen türleri EŞLEŞTİR: "Karayolları Motorlu Araçlar Zorunlu Mali Sorumluluk Sigortası" = "Trafik Sigortası" = "ZMSS" = "ZMS Poliçesi" vb. hepsi AYNI türdür.
- Küçük yazım farkı, ek kelime (Katılım, Poliçesi, Sigortası vb.), büyük/küçük harf farkı ÖNEMSIZ - eşleştir.
- Sadece gerçekten FARKLI bir sigorta ürünü ise (örn: Kasko ≠ Trafik) yeni tür olarak belirt.
- Eşleşen tür varsa MUTLAKA o ID'yi döndür, yeni tür OLUŞTURMA.

Sigorta Şirketleri:
${companiesList}

Poliçe Türleri:
${typesList}

JSON formatında döndür:
{
  "company_id": "eşleşen şirket ID'si veya null",
  "company_name": "eşleşme yoksa şirket adı, eşleşme varsa boş bırak",
  "policy_type_id": "eşleşen tür ID'si veya null",
  "policy_type_name": "eşleşme yoksa tür adı, eşleşme varsa boş bırak",
  "document_title": "poliçenin tam başlığı"
}`;

      const detectionResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: detectionPrompt,
        file_urls: [file_url],
        response_json_schema: {
          type: 'object',
          properties: {
            company_id: { type: 'string' },
            company_name: { type: 'string' },
            policy_type_id: { type: 'string' },
            policy_type_name: { type: 'string' },
            document_title: { type: 'string' }
          }
        }
      });
      
      if (!detectionResult) {
        throw new Error('PDF içinden şirket veya poliçe türü güvenli şekilde tespit edilemedi');
      }

      console.log('[DETECTION] Result:', JSON.stringify(detectionResult));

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
        const companyName = detectionResult.company_name || null;
        console.error(`[AUTO-CREATE COMPANY] Eşleşme bulunamadı: "${companyName}" — otomatik şirket oluşturma kapatıldı.`);
      }

      // Resolve policy type — ID match first (most reliable)
      if (detectionResult.policy_type_id) {
        policyType = allPolicyTypes.find(pt => pt.id === detectionResult.policy_type_id);
        if (policyType) {
          console.log(`[ID-MATCH TYPE] "${detectionResult.policy_type_id}" → "${policyType.name}" eşleştirildi`);
        }
      }

      // Fallback: string matching within company types
      if (!policyType) {
        const companyPolicyTypes = company ? allPolicyTypes.filter(pt => pt.company_id === company.id) : allPolicyTypes;
        const rawTypeName = detectionResult.policy_type_name || '';
        const detectedTypeNorm = normalizeText(rawTypeName);

        policyType = companyPolicyTypes.find(pt => normalizeText(pt.name) === detectedTypeNorm)
          || companyPolicyTypes.find(pt => normalizeText(pt.name).includes(detectedTypeNorm) && detectedTypeNorm.length > 5)
          || companyPolicyTypes.find(pt => detectedTypeNorm.includes(normalizeText(pt.name)) && normalizeText(pt.name).length > 5);

        if (policyType) {
          console.log(`[STRING-MATCH TYPE] "${rawTypeName}" → "${policyType.name}" eşleştirildi`);
        }
      }

      if (!policyType) {
        const rawTypeName = detectionResult.policy_type_name || null;
        console.error(`[AUTO-CREATE TYPE] Eşleşme bulunamadı: "${rawTypeName}" — otomatik tür oluşturma kapatıldı.`);
      }

      const latestRecordBeforeStaging = await getPolicyRecord(base44, record_id);
      if (isStaleRerun(latestRecordBeforeStaging, rerun_batch_id)) {
        return Response.json({
          skipped: true,
          stale: true,
          record_id,
          message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.'
        });
      }

      if (!company || !policyType) {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          company_id: company ? company.id : null,
          company_name: company ? company.name : null,
          policy_type_id: null,
          policy_type_name: null,
          extraction_status: 'failed',
          extraction_error: 'Şirket veya poliçe türü tanımlı değil. Lütfen detaya girerek manuel eşleştirin.'
        }));
        await processNextPendingRecord(base44, record_id);
        return Response.json({ success: true, message: 'Tür bulunamadı, manuel tanımlama bekleniyor.' });
      }

      if (!force_extract) {
        const detectedTitleNorm = normalizeText(detectionResult.document_title || '');
        
        const templates = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ 
          company_id: company.id, 
          is_approved_template: true 
        }, null, 100));
        
        let hasMatchingTemplate = false;
        
        for (const tmpl of templates) {
          const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
          if (tmplTitle && detectedTitleNorm && (tmplTitle === detectedTitleNorm || tmplTitle.includes(detectedTitleNorm) || detectedTitleNorm.includes(tmplTitle))) {
             hasMatchingTemplate = true;
             break;
          }
        }
        
        if (!hasMatchingTemplate) {
          const titleMsg = detectionResult.document_title || policyType.name;
          await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
            company_id: company.id,
            company_name: company.name,
            policy_type_id: policyType.id,
            policy_type_name: policyType.name,
            extraction_status: 'pending_template',
            extraction_error: `Şirket: ${company.name} | Tür/Başlık: ${titleMsg} için henüz referans şablon yok. Lütfen YZ ile analiz edip, kontrol ettikten sonra 'Referans Yap' butonuna basın.`
          }));
          
          // Try to set the description early if available
          if (detectionResult.document_title) {
             const preData = record.extracted_data || {};
             preData.description = detectionResult.document_title;
             await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
               extracted_data: preData
             }));
          }
          
          await processNextPendingRecord(base44, record_id);
          return Response.json({ success: true, skipped: true, message: 'Şablon bekleniyor.' });
        }
      }

      fields = policyType && Array.isArray(policyType.extraction_fields) ? policyType.extraction_fields : [];

      if (fields.length === 0) {
        fields = STANDARD_EXTRACTION_FIELDS;
      }

      // Set policy_type_name from extracted_data using extracted_name_source
      let extractedPolicyTypeName = policyType ? policyType.name : null;
      if (policyType && policyType.extracted_name_source && record.extracted_data) {
        const sourceValue = record.extracted_data[policyType.extracted_name_source];
        if (hasMeaningfulValue(sourceValue)) {
          extractedPolicyTypeName = sourceValue;
        }
      }

      await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        company_id: company ? company.id : null,
        company_name: company ? company.name : null,
        policy_type_id: policyType ? policyType.id : null,
        policy_type_name: extractedPolicyTypeName,
        extraction_status: 'processing',
        extraction_error: null
      }));
    }

    // police_zeyil_adi alanını her zaman ekle (yoksa)
    const hasPoliceZeyilField = fields.some(f => f.key === 'police_zeyil_adi');
    if (!hasPoliceZeyilField) {
      const zeyilField = STANDARD_EXTRACTION_FIELDS.find(f => f.key === 'police_zeyil_adi');
      if (zeyilField) fields = [zeyilField, ...fields];
    }

    const existingData = normalizeExistingExtractedData(record.extracted_data || {});

    // Rerun'da description'ı sil, yeniden çıkartsın
    if (rerun_batch_id) {
      delete existingData['description'];
    }

    // Allianz sağlık poliçelerinde düzenleme_tarihi her zaman çıkarılmalı
    const recCompanyName = (record.company_name || company?.name || '').toLocaleLowerCase('tr-TR');
    const recTypeName = (record.policy_type_name || policyType?.name || '').toLocaleLowerCase('tr-TR');
    const isAllianzSaglik = recCompanyName.includes('allianz') && (recTypeName.includes('sağlık') || recTypeName.includes('saglik') || recTypeName.includes('tamamlayıcı') || recTypeName.includes('tamamlayici'));

    if (isAllianzSaglik) {
      // Düzenleme tarihini zorla yeniden çıkar
      delete existingData['düzenleme_tarihi'];
      delete existingData['duzenleme_tarihi'];

      // Düzenleme tarihi alanını extraction fields'e ekle (yoksa)
      const hasDuzenlemeField = fields.some(f => f.key === 'düzenleme_tarihi' || f.key === 'duzenleme_tarihi');
      if (!hasDuzenlemeField) {
        fields = [...fields, {
          key: 'düzenleme_tarihi',
          label: 'Düzenleme Tarihi',
          type: 'date',
          extraction_hint: 'Poliçenin düzenlenme/tanzim tarihi. "... tarihinde düzenlenmiştir" gibi ifadelerde geçen tarih',
          is_required: false
        }];
      }
    }

    const missingFields = fields.filter((field) => !hasMeaningfulValue(getExistingFieldValue(existingData, field.key)));
    const shouldExtractCurrencyFields = !hasMeaningfulValue(getExistingFieldValue(existingData, 'para_birimi')) || !hasMeaningfulValue(getExistingFieldValue(existingData, 'kur'));

    if (missingFields.length === 0 && !shouldExtractCurrencyFields) {
      const latestRecordBeforeSkipComplete = await getPolicyRecord(base44, record_id);
      if (isStaleRerun(latestRecordBeforeSkipComplete, rerun_batch_id)) {
        return Response.json({
          skipped: true,
          stale: true,
          record_id,
          message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.'
        });
      }

      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extracted_data: existingData,
        extraction_status: 'completed',
        extraction_error: null
      });
      await processNextPendingRecord(base44, record_id);

      return Response.json({
        success: true,
        skipped: true,
        extracted_data: existingData,
        message: 'Eksik alan bulunmadı, mevcut veriler korundu.'
      });
    }

    // Build JSON schema for extraction
    const properties = {};
    for (const field of missingFields) {
      let fieldSchema = { description: field.extraction_hint || field.label };
      if (field.type === 'number' || field.type === 'currency') {
        fieldSchema.type = 'number';
      } else {
        fieldSchema.type = 'string';
      }
      properties[field.key] = fieldSchema;
    }

    const fieldDescriptions = missingFields.map(f => {
      const typeDesc = f.type === 'currency'
        ? 'Para birimi olarak sadece sayısal değer (örn: 15000.50)'
        : f.type === 'number'
        ? 'Sayısal değer'
        : f.type === 'date'
        ? 'Tarih YYYY-MM-DD formatında'
        : 'Metin olarak';
      let hint = f.extraction_hint || '';
      if (f.key === 'police_no') {
        hint = 'Poliçe, Yenileme, Zeyil veya Ürün No alanlarından herhangi biri olabilir';
      }
      return `- ${f.label} (key: "${f.key}"): ${typeDesc}${hint ? ' | İpucu: ' + hint : ''}`;
    }).join('\n');

    // Always add description field if not already present
    const hasDescriptionField = missingFields.some(f => f.key === 'description');
    const currencyAndDescFields = [];
    if (!hasDescriptionField && !hasMeaningfulValue(getExistingFieldValue(existingData, 'description'))) {
      currencyAndDescFields.push('- description (key: "description"): Poliçe başlığı veya türü (örn: "KARAYOLLARI MOTORLU ARAÇLAR ZORUNLU MALİ SORUMLULUK SİGORTA POLİÇESİ")');
    }

    const currencyDescriptions = [];
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'para_birimi'))) {
      currencyDescriptions.push('- para_birimi (key: "para_birimi"): Poliçenin para birimi (TRY, EUR, USD vb.). Eğer açıkça belirtilmemişse TRY yaz.');
    }
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'kur'))) {
      currencyDescriptions.push('- kur (key: "kur"): Poliçede yazılı döviz kuru (sayısal değer). Örn: "1 EUR = 38.50 TL" ise 38.50 yaz. TRY ise 1 yaz. Ödeme planı tablosunda veya poliçe detaylarında bulunabilir.');
    }

    let referenceInfo = '';
    if (company || policyType) {
      try {
        let query = { is_approved_template: true };
        if (company && company.id) {
          query.company_id = company.id;
        } else if (policyType && policyType.id) {
          query.policy_type_id = policyType.id;
        }
        
        // Fetch up to 30 templates for this company to give variety
        const referenceRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter(query, '-updated_date', 30));
        
        const validRefs = referenceRecords.filter(r => r.extracted_data && Object.keys(r.extracted_data).length > 0);

        if (validRefs.length > 0) {
          // Sort to prioritize templates that match the current policy_type_id (ana tür) if available
          validRefs.sort((a, b) => {
             if (policyType && a.policy_type_id === policyType.id && b.policy_type_id !== policyType.id) return -1;
             if (policyType && a.policy_type_id !== policyType.id && b.policy_type_id === policyType.id) return 1;
             return 0;
          });
          
          // Get distinct templates based on description to maximize variety
          const distinctRefs = [];
          const seenDescriptions = new Set();
          
          for (const ref of validRefs) {
            const desc = (ref.extracted_data?.description || ref.policy_type_name || 'Bilinmeyen Tür').trim().toLowerCase();
            if (!seenDescriptions.has(desc)) {
              seenDescriptions.add(desc);
              distinctRefs.push(ref);
            }
            if (distinctRefs.length >= 10) break; // Take up to 10 distinct examples
          }
          
          referenceInfo = `\n\nÖRNEK REFERANS VERİLER (Bu şirkete ait daha önce onaylanmış başarılı çıkarma örnekleri. İncelediğin belgenin türüne/başlığına en çok benzeyen spesifik örneği bul ve veri çıkarma formatı olarak o örneği rehber al):\n`;
          distinctRefs.forEach((ref, idx) => {
             const desc = ref.extracted_data?.description || ref.policy_type_name || 'Bilinmeyen Tür';
             referenceInfo += `\n--- Örnek ${idx+1} (Spesifik Poliçe Türü: ${desc}) ---\n${JSON.stringify(ref.extracted_data, null, 2)}\n`;
          });
          referenceInfo += `\n`;
        }
      } catch (e) {
        console.error('Error fetching reference template:', e);
      }
    }

    const prompt = `Bu bir sigorta poliçesi PDF belgesidir. SADECE aşağıdaki eksik alanları belgeden aynen çıkar.\nDaha önce dolu olan alanlara dokunma, sadece listelenen eksik alanları üret:\n\n${[fieldDescriptions, ...currencyAndDescFields, ...currencyDescriptions].filter(Boolean).join('\n')}${referenceInfo}\nKurallar:\n- Para birimi/tutar alanları için sadece sayısal değer döndür (TL işareti, nokta/virgül ayracı olmadan. Örn: 15000.50)\n- Tarihler için YYYY-MM-DD formatını kullan\n- Bulamadığın alanlar için null döndür\n- Veriyi olduğu gibi al, yorum yapma\n- Sadece JSON formatında yanıt ver`;

    const responseProperties = { ...properties };
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'para_birimi'))) {
      responseProperties.para_birimi = { type: 'string', description: 'Para birimi kodu (TRY, EUR, USD vb.)' };
    }
    if (!hasMeaningfulValue(getExistingFieldValue(existingData, 'kur'))) {
      responseProperties.kur = { type: 'number', description: 'Döviz kuru (TRY için 1)' };
    }
    if (!hasDescriptionField && !hasMeaningfulValue(getExistingFieldValue(existingData, 'description'))) {
      responseProperties.description = { type: 'string', description: 'Poliçe başlığı veya türü' };
    }

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [file_url],
      response_json_schema: {
        type: 'object',
        properties: responseProperties
      }
    });

    const mergedData = {
      ...existingData,
      ...result
    };

    const normalizedData = normalizeExistingExtractedData(mergedData);

    // Allianz sağlık poliçelerinde düzenleme tarihini başlangıç tarihi olarak kullan (normalize sonrası)
    if (isAllianzSaglik) {
      const duzenleme = normalizedData['düzenleme_tarihi'] || normalizedData['duzenleme_tarihi'];
      if (hasMeaningfulValue(duzenleme)) {
        normalizedData.baslangic_tarihi = duzenleme;
        normalizedData['başlangıç_tarihi'] = duzenleme;
      }
    }

    const latestRecordBeforeComplete = await getPolicyRecord(base44, record_id);
    if (isStaleRerun(latestRecordBeforeComplete, rerun_batch_id)) {
      return Response.json({
        skipped: true,
        stale: true,
        record_id,
        message: 'Eski toplu yeniden çalıştırma isteği geçersiz kaldı.'
      });
    }

    // Set policy_type_name from extracted_data using extracted_name_source
    let finalPolicyTypeName = policyType.name;
    if (policyType.extracted_name_source && normalizedData) {
      const sourceValue = normalizedData[policyType.extracted_name_source];
      if (hasMeaningfulValue(sourceValue)) {
        finalPolicyTypeName = sourceValue;
      }
    }

    await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
      extracted_data: normalizedData,
      policy_type_name: finalPolicyTypeName,
      extraction_status: 'completed',
      extraction_error: null
    });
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