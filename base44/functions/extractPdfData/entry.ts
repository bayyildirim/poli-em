import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
};

const withRateLimitRetry = async (operation, maxAttempts = 10) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try { return await operation(); } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) throw error;
      await wait(Math.min(60000, 3000 * Math.pow(2, attempt)) + Math.random() * 2000);
    }
  }
  throw lastError;
};

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Poliçe mi zeyil mi? Yenileme No ≥1 ise Poliçe.', is_required: false },
  { key: 'zeyil_konusu', label: 'ZEYİL KONUSU', type: 'text', extraction_hint: 'Zeyil nedeni/açıklaması.', is_required: false },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Düzenlenme tarihi.', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Sigorta başlangıcı.', is_required: false },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalı adı soyadı.', is_required: false },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Sadece rakamlar.', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası.', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Zeyil no (zeyillerde 0 olamaz).', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt prim. İade varsa negatif.', is_required: false },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'Para birimi.', is_required: true },
  { key: 'kur', label: 'DÖVİZ KURU', type: 'number', extraction_hint: 'Döviz kuru.', is_required: true }
];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let body = {};
  try { body = await req.json(); } catch (_) {}

  const { record_id, file_url, rerun_batch_id, force_extract, force_reextract_all, ai_prompt, police_zeyil_adi } = body;

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!record_id || !file_url) {
      return Response.json({ error: 'Eksik parametreler' }, { status: 400 });
    }

    const recordList = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1));
    const record = recordList[0];
    
    if (!record) {
      return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
    }

    await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, { extraction_status: 'processing' }));

    // Zeyil tür tanımlarını yükle
    let zeyilTypeGroups = {};
    try {
      const userSettings = await withRateLimitRetry(() => base44.asServiceRole.entities.UserSettings.filter({ user_email: user.email }));
      const zeyilSetting = userSettings.find(s => s.zeyil_type_groups);
      if (zeyilSetting?.zeyil_type_groups) {
        zeyilTypeGroups = JSON.parse(zeyilSetting.zeyil_type_groups);
      }
    } catch (e) {
      console.error('Zeyil groups load error:', e.message);
    }

    // 1. Şirket ve tür tespiti (gerekirse)
    if (!record.company_id || !record.policy_type_id || force_extract) {
      const companies = await withRateLimitRetry(() => base44.asServiceRole.entities.Company.list());
      const policyTypes = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.list());
      
      // PolicyType'lardan benzersiz ana türleri çıkar
      const uniqueTypes = [...new Set(policyTypes.map(pt => pt.name))].filter(n => n && n.trim());
      
      const detectionResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/detectCompanyAndType', {
        file_url,
        companies,
        policyTypes,
        globalCategories: uniqueTypes
      }));

      if (detectionResult.company && detectionResult.policyType) {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          company_id: detectionResult.company.id,
          company_name: detectionResult.company.name,
          policy_type_id: detectionResult.policyType.id,
          policy_type_name: detectionResult.policyType.name
        }));
        record.company_id = detectionResult.company.id;
        record.company_name = detectionResult.company.name;
        record.policy_type_id = detectionResult.policyType.id;
        record.policy_type_name = detectionResult.policyType.name;
      } else {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extraction_status: 'pending_type',
          extraction_error: 'Şirket veya poliçe türü tanımlanamadı.'
        }));
        return Response.json({ success: true, message: 'Manuel tanımlama gerekli.' });
      }
    }

    // 2. Şablon eşleştirme
    const existingData = record.extracted_data || {};
    const documentTitle = existingData.description || null;
    
    let matchedTemplate = null;
    if (record.company_id && documentTitle) {
      const templateMatch = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/checkTemplateMatch', {
        company_id: record.company_id,
        document_title: documentTitle,
        expected_doc_type: existingData.police_zeyil_adi === 'Poliçe' ? 'Poliçe' : 'Zeyil'
      }));
      matchedTemplate = templateMatch.matchedTemplate;
    }

    // 3. Eksik alanları çıkar - zeyilTypeGroups'ı yukarıdan al
    const extractionResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/extractMissingFields', {
      existing_data: existingData,
      fields: STANDARD_EXTRACTION_FIELDS,
      file_url,
      ai_prompt: ai_prompt || record.ai_prompt || matchedTemplate?.ai_prompt,
      zeyilTypeGroups
    }));

    const extractedData = extractionResult.extracted_data;

    // 4. Zeyil türünü belirle
    const zeyilResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/determineZeyilType', {
      extracted_data: extractedData,
      zeyilTypeGroups
    }));

    // 5. Sonuçları kaydet
    const updatePayload = {
      extracted_data: extractedData,
      document_type: zeyilResult.document_type,
      zeyil_type: zeyilResult.zeyil_type,
      extraction_status: 'completed',
      extraction_error: null
    };

    if (matchedTemplate?.template_number) {
      updatePayload.used_template_number = matchedTemplate.template_number;
    }

    await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, updatePayload));

    return Response.json({ success: true, extracted_data: extractedData });
  } catch (error) {
    console.error('Extraction error:', error.message);
    if (record_id) {
      await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: 'failed',
        extraction_error: error.message
      })).catch(() => {});
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});