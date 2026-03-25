import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'baslangic_tarihi', label: 'Başlangıç Tarihi', type: 'date', extraction_hint: 'Poliçenin başlangıç tarihi', is_required: false },
  { key: 'adi_soyadi', label: 'Adı Soyadı', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
  { key: 'sigortali_adi', label: 'Sigortalı Adı', type: 'text', extraction_hint: 'Sigortalının adı', is_required: false },
  { key: 'police_no', label: 'Poliçe No', type: 'text', extraction_hint: 'Poliçe numarası', is_required: false },
  { key: 'plaka', label: 'Plaka', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'arac_plaka', label: 'Araç Plakası', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'prim', label: 'Prim', type: 'currency', extraction_hint: 'Sigorta primi', is_required: false },
  { key: 'brüt_prim', label: 'Brüt Prim', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false },
  { key: 'prim_tutarı', label: 'Prim Tutarı', type: 'currency', extraction_hint: 'Sigorta primi tutarı', is_required: false }
];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  const { record_id, file_url, internal_secret } = body;

  try {
    const isInternalCall = internal_secret && internal_secret === Deno.env.get('AGENT_SECRET_TOKEN');
    const user = isInternalCall ? null : await base44.auth.me();
    if (!isInternalCall && !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!record_id || !file_url) {
      return Response.json({ error: 'Eksik parametreler: record_id, file_url gerekli' }, { status: 400 });
    }

    // Get current record first
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id });
    const record = records[0];

    if (!record) {
      return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
    }

    // Update status to processing
    await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
      extraction_status: 'processing'
    });

    let policyType;
    let company;
    let fields = [];

    // If policy_type_id is already set, use it. Otherwise, auto-detect from PDF.
    if (record.policy_type_id) {
      const policyTypes = await base44.asServiceRole.entities.PolicyType.filter({ id: record.policy_type_id });
      if (!policyTypes || policyTypes.length === 0) {
        throw new Error(`Poliçe türü bulunamadı (ID: ${record.policy_type_id}). Lütfen kaydı silin ve yeniden yükleyin.`);
      }
      policyType = policyTypes[0];
      fields = Array.isArray(policyType.extraction_fields) ? policyType.extraction_fields : [];

      if (fields.length === 0) {
        fields = STANDARD_EXTRACTION_FIELDS;
        await base44.asServiceRole.entities.PolicyType.update(policyType.id, {
          extraction_fields: STANDARD_EXTRACTION_FIELDS
        });
      }
    } else {
      // Auto-detect company and policy type from PDF
      const companies = await base44.asServiceRole.entities.Company.filter({});
      const allPolicyTypes = await base44.asServiceRole.entities.PolicyType.filter({});
      
      const companyNamesList = [...new Set(companies.map(c => c.name))].join(', ');
      const typeNamesList = [...new Set(allPolicyTypes.map(t => t.name))].join(', ');

      const detectionPrompt = `Bu bir sigorta poliçesi PDF belgesidir.
      
Lütfen aşağıdakileri belirle:
1. Hangi sigorta şirketi tarafından düzenlenmiştir? Sistemimizde kayıtlı şu şirketlerden biri olabilir: [${companyNamesList}]. Eğer bunlardan biri değilse, belgede yazan şirketi yaz.
2. Bu poliçe hangi türdedir? Sistemimizde daha önce kaydedilmiş şu poliçe türlerinden biri olabilir: [${typeNamesList}]. Eğer bunlardan birine uyuyorsa TAM OLARAK listedeki adıyla yaz. Uymuyorsa, belgede tam olarak hangi tür yazıyorsa onu çıkar. KESİNLİKLE "Diğer" yazma.

JSON formatında döndür: {"company_name": "...", "policy_type_name": "..."}`;

      const detectionResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: detectionPrompt,
        file_urls: [file_url],
        response_json_schema: {
          type: 'object',
          properties: {
            company_name: { type: 'string' },
            policy_type_name: { type: 'string' }
          }
        }
      });
      
      const normalize = (s = '') => String(s).trim().toLowerCase()
        .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
        .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
        .replace(/[^a-z0-9]/g, '');

      if (!detectionResult?.company_name || !detectionResult?.policy_type_name) {
        throw new Error('PDF içinden şirket veya poliçe türü güvenli şekilde tespit edilemedi');
      }
      
      const detectedCompanyNorm = normalize(detectionResult.company_name);
      
      // Try exact normalized match first, then partial
      company = companies.find(c => normalize(c.name) === detectedCompanyNorm)
        || companies.find(c => normalize(c.name).includes(detectedCompanyNorm))
        || companies.find(c => detectedCompanyNorm.includes(normalize(c.name).replace(/sigorta|anonim|turk|sirketi|as/g, '').trim()));

      if (!company) {
        // Last resort: create new company — but log it clearly
        console.error(`[AUTO-CREATE COMPANY] Eşleşme bulunamadı: "${detectionResult.company_name}" — yeni şirket oluşturuluyor`);
        company = await base44.asServiceRole.entities.Company.create({
          name: detectionResult.company_name.toUpperCase(),
          is_active: true
        });
      }

      // Find or create matching policy type
      const policyTypes = await base44.asServiceRole.entities.PolicyType.filter({ company_id: company.id });
      const detectedTypeNorm = normalize(detectionResult.policy_type_name);
      policyType = policyTypes.find(pt => normalize(pt.name) === detectedTypeNorm)
        || policyTypes.find(pt => normalize(pt.name).includes(detectedTypeNorm))
        || policyTypes.find(pt => detectedTypeNorm.includes(normalize(pt.name)));

      if (!policyType) {
        console.error(`[AUTO-CREATE TYPE] Eşleşme bulunamadı: "${detectionResult.policy_type_name}" — yeni tür oluşturuluyor`);
        policyType = await base44.asServiceRole.entities.PolicyType.create({
          name: detectionResult.policy_type_name,
          company_id: company.id,
          company_name: company.name,
          extraction_fields: STANDARD_EXTRACTION_FIELDS
        });
      }

      // Önce şirket ve türü kaydet, detay çıkarımı ikinci aşamada çalışsın
      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        company_id: company.id,
        company_name: company.name,
        policy_type_id: policyType.id,
        policy_type_name: policyType.name,
        extraction_status: 'pending',
        extraction_error: null
      });

      return Response.json({
        success: true,
        staged: true,
        record_id,
        company_name: company.name,
        policy_type_name: policyType.name,
        message: 'Şirket ve tür belirlendi, detay çıkarımı yeniden sıraya alındı.'
      });
    }

    // Build JSON schema for extraction
    const properties = {};
    for (const field of fields) {
      let fieldSchema = { description: field.extraction_hint || field.label };
      if (field.type === 'number' || field.type === 'currency') {
        fieldSchema.type = 'number';
      } else {
        fieldSchema.type = 'string';
      }
      properties[field.key] = fieldSchema;
    }

    const fieldDescriptions = fields.map(f => {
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

    const prompt = `Bu bir sigorta poliçesi PDF belgesidir. Aşağıdaki alanları belgeden aynen çıkar:

${fieldDescriptions}
- para_birimi (key: "para_birimi"): Poliçenin para birimi (TRY, EUR, USD vb.). Eğer açıkça belirtilmemişse TRY yaz.
- kur (key: "kur"): Poliçede yazılı döviz kuru (sayısal değer). Örn: "1 EUR = 38.50 TL" ise 38.50 yaz. TRY ise 1 yaz. Ödeme planı tablosunda veya poliçe detaylarında bulunabilir.

Kurallar:
- Para birimi alanları için sadece sayısal değer döndür (TL işareti, nokta/virgül ayracı olmadan. Örn: 15000.50)
- Tarihler için YYYY-MM-DD formatını kullan
- Bulamadığın alanlar için null döndür  
- Veriyi olduğu gibi al, yorum yapma
- Sadece JSON formatında yanıt ver`;

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [file_url],
      response_json_schema: {
        type: 'object',
        properties: {
          ...properties,
          para_birimi: { type: 'string', description: 'Para birimi kodu (TRY, EUR, USD vb.)' },
          kur: { type: 'number', description: 'Döviz kuru (TRY için 1)' }
        }
      }
    });

    // Normalize policy number variants into single 'police_no' field
    const policeNoVariants = ['yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];
    const normalizedData = { ...result };
    let policeNoValue = result.police_no;
    
    for (const variant of policeNoVariants) {
      if (result[variant] && !policeNoValue) {
        policeNoValue = result[variant];
      }
      delete normalizedData[variant];
    }
    
    if (policeNoValue) {
      normalizedData.police_no = policeNoValue;
    }

    await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
      extracted_data: normalizedData,
      extraction_status: 'completed',
      extraction_error: null
    });

    return Response.json({ success: true, extracted_data: result });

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