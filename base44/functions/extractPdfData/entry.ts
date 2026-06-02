import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

const normalizeText = (val = '') => String(val).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const isDefinitelyPolice = (normVal) => ['police', 'poliçe', 'yenileme', 'anapolice'].some(k => normVal.includes(k));

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Bu belge "Poliçe" mi yoksa "Zeyil/Ek Belge" mi?', is_required: false },
  { key: 'zeyil_konusu', label: 'ZEYİL KONUSU', type: 'text', extraction_hint: 'Zeyilname/ek belgenin nedeni (örn: "Prim Artışı", "Şoför Değişikliği").', is_required: false },
  { key: 'description', label: 'AÇIKLAMA', type: 'text', extraction_hint: 'Poliçenin başlık/açıklaması (örn: "Karayolu Motorlu Araçlar Zorunlu Mali Sorumluluk Sigortası"))', is_required: false },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Poliçenin yazılış/düzenleme tarihi (YYYY-MM-DD formatı).', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Sigorta kapsamının başladığı tarih (YYYY-MM-DD formatı).', is_required: false },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalı kişinin tam adı ve soyadı.', is_required: false },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Poliçe numarası (sadece rakamlar ve çizgi, başında sıfır varsa koru).', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası (örn: 34ABC123, 06DE2025).', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Zeyil/ek belge numarası (zeyillerde 0 olamaz).', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt sigorta primi (negatif ise İADE/İPTAL zeyilidir).', is_required: false },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'Para birimi kodu (TRY, USD, EUR vb).', is_required: true },
  { key: 'kur', label: 'DÖVİZ KURU', type: 'number', extraction_hint: 'Döviz kuru (sayısal, örn: 1.5, 32.5).', is_required: true }
];

// --- 1. ŞABLON EŞLEŞME KONTROLÜ ---
async function checkTemplateMatch(base44, companyId, documentTitle, expectedDocType) {
  if (!companyId || !documentTitle) return { matchedTemplate: null };
  const templates = await base44.asServiceRole.entities.PolicyTemplate.filter({ company_id: companyId });
  const docTitleNorm = normalizeText(documentTitle);
  
  let bestMatch = null;
  let highestScore = 0;

  for (const temp of templates) {
    if (temp.document_type && temp.document_type !== expectedDocType) continue;
    const tempNameNorm = normalizeText(temp.policy_type_name || '');
    if (docTitleNorm.includes(tempNameNorm) || tempNameNorm.includes(docTitleNorm)) {
      bestMatch = temp;
      break; 
    }
  }
  return { matchedTemplate: bestMatch };
}

// --- 2. EKSİK ALANLARI ÇIKARMA (LLM) ---
async function extractMissingFields(base44, existingData, fields, fileUrl, aiPrompt, zeyilTypeGroups) {
  const missingFields = fields.filter(f => existingData[f.key] === undefined || existingData[f.key] === null || existingData[f.key] === '');
  
  console.log(`[EXTRACT] Eksik alan sayısı: ${missingFields.length}`);
  console.log(`[EXTRACT] Eksik alanlar: ${missingFields.map(f => f.key).join(', ')}`);
  
  if (missingFields.length === 0) {
    console.log('[EXTRACT] Tüm alanlar dolu, LLM çağrısı yapılmıyor');
    return { extracted_data: existingData };
  }

  const fieldProps = {};
  missingFields.forEach(f => {
    fieldProps[f.key] = {
      type: (f.type === 'number' || f.type === 'currency') ? 'number' : 'string',
      description: f.extraction_hint || f.label
    };
  });

  const fieldList = missingFields.map(f => `- ${f.label}: ${f.extraction_hint}`).join('\n');
  const prompt = `Türkçe sigorta poliçesi PDF'sinden bu alanları ARA VE ÇIKAR:\n\n${fieldList}\n\nKURALLAR:\n- Tarihler: YYYY-MM-DD formatı\n- Para: sadece rakam ve nokta (örn: 1500.50)\n- Plaka: BÜYÜK harfler, boş yok\n- Bulamazsan null yaz\n- Türkçe karakterleri düzelt\n${aiPrompt ? '\nÖZEL TALIMAT: ' + aiPrompt : ''}\n\nSonuç: sadece JSON`;

  console.log('[EXTRACT] LLM çağrısı yapılıyor...');
  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    file_urls: [fileUrl],
    model: 'gemini_3_flash',
    response_json_schema: { type: 'object', properties: fieldProps }
  });
  
  console.log('[EXTRACT] LLM sonuçları:', JSON.stringify(result));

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
          const canonicalNamesObj = data.canonical_names || {};
          if (canonicalNamesObj && typeof canonicalNamesObj === 'object') {
            // canonical_names içinde tüm aliasları topla
            const allAliases = [];
            Object.entries(canonicalNamesObj).forEach(([canonical, aliases]) => {
              if (Array.isArray(aliases)) {
                allAliases.push(...aliases);
              }
            });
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

  return { extracted_data: { ...existingData, ...result } };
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
      // data yapısı: { label: '...', canonical_names: { '...': [...] } }
      if (data && typeof data === 'object') {
        const canonicalNamesObj = data.canonical_names || {};
        if (canonicalNamesObj && typeof canonicalNamesObj === 'object') {
          const allAliases = [];
          Object.entries(canonicalNamesObj).forEach(([canonical, aliases]) => {
            if (Array.isArray(aliases)) {
              allAliases.push(...aliases);
            }
          });
          const matchedAlias = allAliases.find((alias) => normalizeText(String(alias)) === zeyilNorm);
          if (matchedAlias) {
            mappedType = mainType;
            break;
          }
        }
      }
    }
    
    // Prim değerine göre plus/minus/zero
    const totalPrim = parseFloat(extractedData.brüt_prim || extractedData.prim || 0);
    zeyil_type = totalPrim === 0 ? 'zero' : totalPrim < 0 ? 'minus' : 'plus';
  }

  return { document_type, zeyil_type };
}

// --- ANA HANDLER ---

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let body = {};
  try { body = await req.json(); } catch (_) {}

  const { record_id, file_url, force_extract, ai_prompt } = body;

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

    // 1. Eksik alanları çıkar
    const existingData = record.extracted_data || {};
    console.log('[HANDLER] Başlangıç - Mevcut veriler:', JSON.stringify(existingData));
    
    const extractionResult = await extractMissingFields(base44, existingData, STANDARD_EXTRACTION_FIELDS, file_url, ai_prompt || record.ai_prompt, zeyilTypeGroups);
    const extractedData = extractionResult.extracted_data;
    const documentTitle = extractedData.description || null;
    
    console.log('[HANDLER] Extraction sonrası:', JSON.stringify(extractedData));
    console.log('[HANDLER] Document Title:', documentTitle);

    // 2. Şirket ve tür tespiti
    let companyId = record.company_id;
    let companyName = record.company_name;
    let policyTypeId = record.policy_type_id;
    let policyTypeName = record.policy_type_name;

    if (!companyId || force_extract) {
      if (!documentTitle) {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'PDF\'den poliçe açıklaması çıkarılamadı.'
        });
        return Response.json({ success: true, message: 'Açıklama tanımlaması gerekli.' });
      }

      const companies = await base44.asServiceRole.entities.Company.list();
      const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
      const detectionResult = await detectCompanyAndType(base44, file_url, companies, policyTypes);

      if (detectionResult.company) {
        companyId = detectionResult.company.id;
        companyName = detectionResult.company.name;
      } else {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Şirket tanımlanamadı.'
        });
        return Response.json({ success: true, message: 'Şirket tanımlaması gerekli.' });
      }
    }

    // 3. Şablon eşleştirme
    let matchedTemplate = null;
    if (companyId && documentTitle) {
      const templateMatch = await checkTemplateMatch(base44, companyId, documentTitle, extractedData.police_zeyil_adi === 'Poliçe' ? 'Poliçe' : 'Zeyil');
      matchedTemplate = templateMatch.matchedTemplate;
    }

    // 4. Tür tanımlaması
    if (!policyTypeId || force_extract) {
      if (!documentTitle) {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Tür tanımlanamadı.'
        });
        return Response.json({ success: true, message: 'Tür tanımlaması gerekli.' });
      }

      const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
      const detectionResult = await detectCompanyAndType(base44, file_url, companyId ? [{ id: companyId, name: companyName }] : [], policyTypes);

      if (detectionResult.policyType) {
        policyTypeId = detectionResult.policyType.id;
        policyTypeName = detectionResult.policyType.name;
      } else {
        await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
          extracted_data: extractedData,
          extraction_status: 'pending_type',
          extraction_error: 'Poliçe türü tanımlanamadı.'
        });
        return Response.json({ success: true, message: 'Tür tanımlaması gerekli.' });
      }
    }

    // 5. Zeyil türünü belirle
    console.log('[HANDLER] Zeyil türü belirleniyor...', extractedData.police_zeyil_adi);
    const zeyilResult = determineZeyilType(extractedData, zeyilTypeGroups);
    console.log('[HANDLER] Zeyil sonuçları:', JSON.stringify(zeyilResult));

    // 6. Sonuçları kaydet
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

    if (matchedTemplate?.template_number) {
      updatePayload.used_template_number = matchedTemplate.template_number;
    }

    console.log('[HANDLER] Update payload:', JSON.stringify(updatePayload));
    await base44.asServiceRole.entities.PolicyRecord.update(record_id, updatePayload);

    return Response.json({ success: true, extracted_data: extractedData, debug: { 
      missingFields: Object.keys(existingData).filter(k => !extractedData[k]),
      filledFields: Object.keys(extractedData).filter(k => extractedData[k])
    }});
  } catch (error) {
    console.error('Extraction error:', error.message);
    if (record_id) {
      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: 'failed',
        extraction_error: error.message
      }).catch(() => {});
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});