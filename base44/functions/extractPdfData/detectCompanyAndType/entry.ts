import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    // Çağıran, ücretli YZ çağrısının parametrelerini belirlediği için yalnızca admin kullanabilir.
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const { file_url, companies, policyTypes, globalCategories } = await req.json();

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

  const prompt = `Sen Türkçe sigorta poliçesi okuma uzmanısın. DOSYA ADINI TAMAMEN YOKSAY - sadece PDF İÇERİĞİNİ oku.

PDF'i dikkatlice oku ve şu 3 bilgiyi ÇIKAR:

1. company_id: Aşağıdaki listeden PDF'deki şirket adıyla eşleşen şirketin ID'si
2. policy_type_name: Aşağıdaki listeden PDF'deki poliçe türüyle BİREBİR eşleşen tür
3. document_title: PDF'in en üstünde/ortasında yazan BAŞLIK

Sigorta Şirketleri (ID - Ad):
${companiesList}

Poliçe Türleri (tam liste - SADECE bunlardan biri):
${typesList}

ÇIKTI FORMATI (sadece JSON):
{
  "company_id": "şirket ID'si veya null",
  "company_name": "şirket adı (isteğe bağlı)",
  "policy_type_name": "tür adı veya null", 
  "document_title": "PDF başlığı"
}

ÖNEMLİ KURALLAR:
- ⚠️ DOSYA ADINOKU! Sadece PDF içeriğine bak
- PDF'de "Anadolu Sigorta" yazıyorsa → company_id: "69c34b71b01ebf0b9f7c1c54"
- PDF'de "Ferdi Kaza" yazıyorsa → policy_type_name: "FERDİ KAZA" (listedeki gibi)
- document_title: PDF'deki tam başlık (örn: "FERDİ KAZA SİGORTASI POLİÇESİ")
- Sadece JSON döndür, başka metin yok!`;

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

  // Şirket eşleştirme - LLM'in company_id'sini kullan veya document_title'dan çıkar
  let company = null;
  
  // 1. LLM'in company_id'sini kullan
  if (result.company_id) {
    company = companies.find(c => c.id === result.company_id);
  }
  
  // 2. LLM company_name döndürdüyse eşleştir
  if (!company && result.company_name) {
    const detectedCompanyNorm = normalizeText(result.company_name);
    company = companies.find(c => normalizeText(c.name) === detectedCompanyNorm)
      || companies.find(c => normalizeText(c.name).includes(detectedCompanyNorm))
      || companies.find(c => detectedCompanyNorm.includes(normalizeText(c.name)));
  }
  
  // 3. document_title'dan şirket çıkar
  if (!company && result.document_title) {
    const docTitle = normalizeText(result.document_title);
    for (const c of companies) {
      const companyNorm = normalizeText(c.name);
      const companyShort = normalizeText(c.name.replace(/sigorta|anonim|türk|şirketi|a\.?ş\.?/gi, '').trim());
      if (docTitle.includes(companyNorm) || docTitle.includes(companyShort) || companyNorm.includes(docTitle)) {
        company = c;
        break;
      }
    }
  }

  // Tür eşleştirme - önce birebir, sonra kısmi, sonra document_title'dan
  let policyType = null;
  
  // 1. LLM'in policy_type_name'ini kullan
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
  
  // 2. document_title'dan tür çıkar
  if (!policyType && result.document_title) {
    const docTitle = normalizeText(result.document_title);
    for (const pt of policyTypes) {
      const ptNorm = normalizeText(pt.name);
      if (docTitle.includes(ptNorm) || ptNorm.includes(docTitle)) {
        policyType = pt;
        break;
      }
    }
  }

  return {
    company,
    policyType,
    document_title: result.document_title
  };
};