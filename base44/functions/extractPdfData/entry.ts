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

  const { record_id, file_url, force_extract, ai_prompt } = body;

  try {
    if (!record_id || !file_url) {
      return Response.json({ error: 'Eksik parametreler' }, { status: 400 });
    }

    // Kaydı getir
    const recordList = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1));
    const record = recordList[0];
    
    if (!record) {
      return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
    }

    // Durumu processing yap
    await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, { extraction_status: 'processing' }));

    // Zeyil tür tanımları - varsayılan değerler
    const zeyilTypeGroups = {
      plus: { label: 'Artı Primli', canonical_names: {} },
      minus: { label: 'Eksi Primli', canonical_names: {} },
      zero: { label: 'Pirimsiz', canonical_names: {} }
    };

    // 1. İlk adım: Açıklama/başlık ve eksik alanları çıkar
    const existingData = record.extracted_data || {};
    const extractionResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/extractMissingFields', {
      existing_data: existingData,
      fields: STANDARD_EXTRACTION_FIELDS,
      file_url,
      ai_prompt: ai_prompt || record.ai_prompt,
      zeyilTypeGroups
    }));

    if (!extractionResult || !extractionResult.extracted_data) {
      await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: 'failed',
        extraction_error: 'Alanlar çıkarılamadı'
      }));
      return Response.json({ error: 'Veri çıkarma başarısız' }, { status: 500 });
    }

    const extractedData = extractionResult.extracted_data;
    const documentTitle = extractedData.description || null;

    // 2. Şirket ve tür tespiti (şirket olmayıp veya tür belirtilmemiş ise)
    if (!record.company_id || force_extract) {
      if (!documentTitle) {
        // Açıklama yoksa şirket tanımlanamaz
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'PDF\'den poliçe açıklaması çıkarılamadı. İlk olarak açıklama tanımlanması gerekmektedir.'
        }));
        return Response.json({ success: true, message: 'Açıklama tanımlaması gerekli.' });
      }

      const companies = await withRateLimitRetry(() => base44.asServiceRole.entities.Company.list());
      const policyTypes = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.list());
      const uniqueTypes = [...new Set(policyTypes.map(pt => pt.name))].filter(n => n && n.trim());
      
      const detectionResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/detectCompanyAndType', {
        file_url,
        companies,
        policyTypes,
        globalCategories: uniqueTypes
      }));

      if (detectionResult.company) {
        record.company_id = detectionResult.company.id;
        record.company_name = detectionResult.company.name;
        
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          company_id: record.company_id,
          company_name: record.company_name
        }));
      } else {
        // Şirket tanımlanamadı
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Şirket tanımlanamadı. Lütfen manuel olarak atayınız.'
        }));
        return Response.json({ success: true, message: 'Şirket tanımlaması gerekli.' });
      }
    }

    // 3. Şablon eşleştirme
    let matchedTemplate = null;
    if (record.company_id && documentTitle) {
      const templateMatch = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/checkTemplateMatch', {
        company_id: record.company_id,
        document_title: documentTitle,
        expected_doc_type: extractedData.police_zeyil_adi === 'Poliçe' ? 'Poliçe' : 'Zeyil'
      }));
      matchedTemplate = templateMatch.matchedTemplate;
    }

    // 4. Tür tanımlaması
    if (!record.policy_type_id || force_extract) {
      if (!documentTitle) {
        // Açıklama yoksa tür tanımlanamaz
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Tür tanımlanamadı - açıklama gereklidir.'
        }));
        return Response.json({ success: true, message: 'Tür tanımlaması için açıklama gerekli.' });
      }

      const policyTypes = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyType.list());
      const uniqueTypes = [...new Set(policyTypes.map(pt => pt.name))].filter(n => n && n.trim());

      const typeDetectionResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/detectCompanyAndType', {
        file_url,
        companies: record.company_id ? [{ id: record.company_id, name: record.company_name }] : [],
        policyTypes,
        globalCategories: uniqueTypes
      }));

      if (typeDetectionResult.policyType) {
        record.policy_type_id = typeDetectionResult.policyType.id;
        record.policy_type_name = typeDetectionResult.policyType.name;

        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          policy_type_id: record.policy_type_id,
          policy_type_name: record.policy_type_name
        }));
      } else {
        // Tür bulunamadı ama şirket ve açıklama var
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Poliçe türü tanımlanamadı. Lütfen manuel olarak seçiniz.'
        }));
        return Response.json({ success: true, message: 'Tür tanımlaması gerekli.' });
      }
    }

    // 5. Zeyil türünü belirle
    const zeyilResult = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData/determineZeyilType', {
      extracted_data: extractedData,
      zeyilTypeGroups
    }));

    // 6. Sonuçları kaydet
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