import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    // Çağıran, ücretli YZ çağrısının dosyasını ve istemini belirlediği için yalnızca admin kullanabilir.
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const { existing_data, fields, file_url, ai_prompt, zeyilTypeGroups } = await req.json();

    const result = await extractMissingFields(base44, existing_data, fields, file_url, ai_prompt, zeyilTypeGroups);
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
  return ['police', 'poliçe', 'yenileme', 'anapolice'].some(k => normalizedValue.includes(k));
};

const resolveMappedZeyilType = (rawValue, zeyilTypeGroups = {}) => {
  const normalizedRawValue = normalizeText(rawValue);
  if (!normalizedRawValue) return null;
  if (isDefinitelyPolice(normalizedRawValue)) return 'Poliçe';

  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    if (normalizeText(mainType) === normalizedRawValue) return mainType;
    const matchedAlias = (aliases || []).find((alias) => normalizeText(alias) === normalizedRawValue);
    if (matchedAlias) return mainType;
  }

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
  return bestMatch;
};

const extractMissingFields = async (base44, existingData, fields, file_url, ai_prompt, zeyilTypeGroups) => {
  const missingFields = fields.filter((field) => {
    const value = existingData[field.key];
    return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
  });

  if (missingFields.length === 0) {
    return { extracted_data: existingData };
  }

  const fieldDescriptions = missingFields.map(f => {
    const typeDesc = f.type === 'currency' ? 'Sayısal değer' : f.type === 'number' ? 'Sayısal değer' : f.type === 'date' ? 'Tarih YYYY-MM-DD' : 'Metin';
    let hint = f.extraction_hint || '';
    return `- ${f.label} (key: "${f.key}"): ${typeDesc}${hint ? ' | ' + hint : ''}`;
  }).join('\n');

  const customNote = ai_prompt ? `\n\n⚠️ ÖZEL TALİMAT: ${ai_prompt}` : '';

  const prompt = `Sigorta poliçesi PDF'inden eksik alanları çıkar:\n\n${fieldDescriptions}${customNote}\n\nKurallar: Sayısal değerler sadece rakam, tarihler YYYY-MM-DD. Bulamazsan null. PDF'de yıldızlı/maskeli görünen AD, ÜNVAN, ADRES, TCK/VERGİ NO, PLAKA veya başka herhangi bir metin değerini yıldızları ve görünen karakterleriyle AYNEN al; yıldızları silme, gerçek değeri tahmin etme, null veya boş değere çevirme. Bozuk Türkçe karakterleri düzelt.`;

  const responseProperties = {};
  for (const field of missingFields) {
    responseProperties[field.key] = {
      type: (field.type === 'number' || field.type === 'currency') ? 'number' : 'string',
      description: field.extraction_hint || field.label
    };
  }

  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    file_urls: [file_url],
    model: 'gemini_3_flash',
    response_json_schema: { type: 'object', properties: responseProperties }
  });

  if (!result) throw new Error('LLM veri çıkaramadı');

  // Zeyil türü eşleştirme
  if (result.police_zeyil_adi) {
    const mappedType = resolveMappedZeyilType(result.police_zeyil_adi, zeyilTypeGroups);
    if (mappedType) result.police_zeyil_adi = mappedType;
  }

  return { extracted_data: { ...existingData, ...result } };
};