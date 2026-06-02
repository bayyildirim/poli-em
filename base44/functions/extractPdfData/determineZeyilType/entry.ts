import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { extractedData, zeyilTypeGroups } = await req.json();
    
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const result = determineZeyilType(extractedData, zeyilTypeGroups);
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

  let bestMatch = null, bestMatchLength = 0;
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

const determineZeyilType = (extractedData, zeyilTypeGroups = {}) => {
  const zeyilRaw = extractedData.police_zeyil_adi || '';
  const zeyilNorm = normalizeText(zeyilRaw);
  
  const isPolice = isDefinitelyPolice(zeyilNorm);
  const document_type = isPolice ? 'Poliçe' : (zeyilRaw ? 'Zeyil' : null);
  
  let zeyil_type = null;
  if (document_type === 'Zeyil') {
    const mappedType = resolveMappedZeyilType(zeyilRaw, zeyilTypeGroups);
    zeyil_type = mappedType || zeyilRaw;
    
    // Prim değerine göre plus/minus/zero
    const primFields = ['prim', 'brüt_prim', 'prim_tutarı'];
    let total = 0, hasVal = false;
    for (const k of primFields) {
      const v = extractedData[k];
      if (v != null && v !== '' && !isNaN(parseFloat(v))) { total += parseFloat(v); hasVal = true; }
    }
    if (hasVal) {
      const fullText = JSON.stringify(extractedData).toLowerCase();
      if ((fullText.includes('iade') || fullText.includes('iptal')) && total > 0) total = -Math.abs(total);
      zeyil_type = total === 0 ? 'zero' : total < 0 ? 'minus' : 'plus';
    }
  }

  return { document_type, zeyil_type };
};