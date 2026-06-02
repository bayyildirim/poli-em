import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { file_url, companies, policyTypes, globalCategories } = await req.json();
    
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const result = await detectCompanyAndType(base44, file_url, companies, policyTypes, globalCategories);
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const isDefinitelyPolice = (normalizedValue) => {
  if (!normalizedValue) return false;
  if (['police', 'policee', 'policepolice', 'policepoliçe', 'poliçe', 'policebelgesi', 'anapolice', 'yenileme', 'yenilepeliçe'].includes(normalizedValue)) return true;
  if (normalizedValue.includes('anapolice') || normalizedValue.includes('yenileme')) return true;
  if (normalizedValue.includes('police') && !normalizedValue.includes('zeyil') && !normalizedValue.includes('iptal') && !normalizedValue.includes('degis') && !normalizedValue.includes('tecdit') && !normalizedValue.includes('iade') && !normalizedValue.includes('tahakkuk') && !normalizedValue.includes('satis') && !normalizedValue.includes('ekbelge')) {
    return true;
  }
  return false;
};

const detectCompanyAndType = async (base44, file_url, companies, policyTypes, globalCategories) => {
  const companiesIndexed = companies.map((c, i) => ({ idx: i + 1, id: c.id, name: c.name }));
  const companiesList = companiesIndexed.map(c => `${c.idx}. [ID:${c.id}] ${c.name}`).join('\n');
  
  // policyTypes'tan benzersiz ana türleri çıkar
  const uniqueTypes = [...new Set(policyTypes.map(pt => pt.name))].filter(n => n && n.trim());
  const typesList = uniqueTypes.map((t, i) => `${i + 1}. ${t}`).join('\n');

  const prompt = `Sigorta poliçesi PDF'inden aşağıdaki bilgileri çıkar:

1. company_id: Aşağıdaki listeden eşleşen şirketin ID'si (yoksa null)
2. company_name: Şirket eşleşmediyse şirket adı (eşleştiyse boş)
3. policy_type_name: Aşağıdaki "Poliçe Türleri" listesinden BİREBİR eşleşen türü seç. Liste dışı yazma.
4. document_title: Belge başlığında yazan metni aynen döndür (genellikle "Poliçe" veya "Zeyilname" gibi).

Sigorta Şirketleri:
${companiesList}

Poliçe Türleri (BİREBİR eşleşmelidir):
${typesList}

Kurallar:
- policy_type_name SADECE yukarıdaki listeden biri olmalı. Liste dışı yazma.
- document_title PDF'deki başlık (örn: "Anadolu Sigorta Poliçesi", "Zeyilname").
- "Poliçe", "Sigorta Poliçesi" gibi genel kelimeleri ana tür sanma.
- Bulamazsan null döndür.
- Yorum ekleme, sadece JSON dön.`;

  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    file_urls: [file_url],
    model: 'gemini_3_flash',
    response_json_schema: {
      type: 'object',
      properties: {
        company_id: { type: 'string' },
        company_name: { type: 'string' },
        policy_type_name: { type: 'string' },
        document_title: { type: 'string' }
      }
    }
  });

  if (!result) throw new Error('PDF içinden veri çıkarılamadı');

  // Şirket eşleştirme
  let company = null;
  if (result.company_id) {
    company = companies.find(c => c.id === result.company_id);
  }
  if (!company && result.company_name) {
    const detectedCompanyNorm = normalizeText(result.company_name);
    company = companies.find(c => normalizeText(c.name) === detectedCompanyNorm)
      || companies.find(c => normalizeText(c.name).includes(detectedCompanyNorm))
      || companies.find(c => detectedCompanyNorm.includes(normalizeText(c.name).replace(/sigorta|anonim|turk|sirketi|as/g, '').trim()));
  }

  // Tür eşleştirme - önce birebir, sonra kısmi
  let policyType = null;
  if (result.policy_type_name) {
    const rawTypeName = result.policy_type_name.trim();
    const detectedTypeNorm = normalizeText(rawTypeName);
    
    // Birebir eşleşme
    policyType = policyTypes.find(pt => normalizeText(pt.name) === detectedTypeNorm);
    
    // Kısmi eşleşme (içinde geçen)
    if (!policyType) {
      policyType = policyTypes.find(pt => normalizeText(pt.name).includes(detectedTypeNorm));
    }
    if (!policyType) {
      policyType = policyTypes.find(pt => detectedTypeNorm.includes(normalizeText(pt.name)));
    }
  }

  return {
    company,
    policyType,
    document_title: result.document_title
  };
};