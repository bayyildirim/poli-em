import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { extractedData, zeyilTypeGroups } = await req.json();
    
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
    // Geniş prim alanı listesi - tüm olası varyantlar
    const primFields = [
      'prim', 'brüt_prim', 'brut_prim', 'prim_tutarı', 'prim_tutari',
      'zeyil_prim', 'zeyil_poliçe_primi', 'zeyil_police_primi', 'zeyil_poliçe_premi',
      'net_prim', 'toplam_prim', 'sigorta_primi', 'police_primi'
    ];
    let total = 0, hasVal = false;
    for (const k of primFields) {
      const v = extractedData[k];
      if (v != null && v !== '' && v !== 'NULL') {
        const parsed = parseFloat(String(v).replace(/,/g, '.').replace(/[^0-9.\-]/g, ''));
        if (!isNaN(parsed)) { total += parsed; hasVal = true; }
      }
    }

    // Prim değeri bulunamadıysa description/açıklama metninden sıfır kontrolü yap
    if (!hasVal) {
      const fullText = JSON.stringify(extractedData).toLowerCase();
      const zeroPatterns = [
        'prim.*:.*0[,.]00', 'prim.*0[,.]00', '0[,.]00.*prim',
        'pirimsiz', 'prim yok', 'bedeı degisiklik', 'bedel degisiklik',
        'bedel değişiklik bulunmamaktadır', 'bedel degisiklik bulunmamaktadir',
        'sadece bilgi', 'bilgi zeyili'
      ];
      for (const pattern of zeroPatterns) {
        if (new RegExp(pattern).test(fullText)) { total = 0; hasVal = true; break; }
      }
    }

    if (hasVal) {
      const fullText = JSON.stringify(extractedData).toLowerCase();
      if ((fullText.includes('iade') || fullText.includes('iptal')) && total > 0) total = -Math.abs(total);
      zeyil_type = total === 0 ? 'zero' : total < 0 ? 'minus' : 'plus';
    }
  }

  return { document_type, zeyil_type };
};