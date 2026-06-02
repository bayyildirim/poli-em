// Zeyil türü belirleme ve işleme mantığı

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

const hasMeaningfulValue = (value, key = null) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return false;
    if (key === 'zeyil_no') {
      const normalized = trimmed.replace(/[\s\-–—_.\/\\]+/g, '');
      if (normalized.length === 0) return false;
      return true;
    }
    return true;
  }
  return true;
};

// Prim değerlerinin 0 olup olmadığını kontrol et
const areAllPrimsZero = (data) => {
  const primValues = ['brüt_prim', 'prim', 'prim_tutarı']
    .map(k => data[k])
    .filter(v => v != null);
  
  if (primValues.length === 0) return false;
  return primValues.every(p => p === 0 || p === '0' || p === '0.00');
};

// Zeyil türü belirleme
const determineZeyilType = (normalizedData, sourceText, zeyilTypeGroups = {}) => {
  const zeyilSourceNorm = normalizeText(sourceText);
  
  // Özel kontrol: Zeyil + 0 prim = "Pirimsiz" (zero)
  if (normalizedData.police_zeyil_adi && !isDefinitelyPolice(normalizeText(normalizedData.police_zeyil_adi))) {
    if (areAllPrimsZero(normalizedData)) {
      return 'zero';
    }
  }
  
  // Özel durumlar (birden fazla kelime kombinasyonu)
  if (zeyilSourceNorm.includes('sigortalinindegismesinedeniyleiptal') || zeyilSourceNorm.includes('devirdendolayifesih') || zeyilSourceNorm.includes('satis')) {
    return 'plus';
  }
  if ((zeyilSourceNorm.includes('dain') && zeyilSourceNorm.includes('murtein')) || (zeyilSourceNorm.includes('menfaatbilgisi') && zeyilSourceNorm.includes('degis'))) {
    return 'zero';
  }
  
  // Dinamik eşleştirme: zeyilTypeGroups
  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    const mainTypeNorm = normalizeText(mainType);
    if (mainTypeNorm && mainTypeNorm !== 'police' && mainTypeNorm !== 'poliçe' && zeyilSourceNorm.includes(mainTypeNorm)) {
      return mainType;
    }
    for (const alias of (aliases || [])) {
      const aliasNorm = normalizeText(alias);
      if (aliasNorm && zeyilSourceNorm.includes(aliasNorm)) {
        return mainType;
      }
    }
  }
  
  // Fallback: temel anahtar kelimeler
  if (zeyilSourceNorm.includes('iade')) return 'minus';
  if (zeyilSourceNorm.includes('tahakkuk')) return 'plus';
  if (zeyilSourceNorm.includes('iptal')) return 'minus';
  if (zeyilSourceNorm.includes('tecdit')) return 'plus';
  
  return null;
};

export { determineZeyilType, areAllPrimsZero, isDefinitelyPolice, normalizeText, hasMeaningfulValue };