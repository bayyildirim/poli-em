// Zeyil türü (plus/minus/zero) belirleme utility fonksiyonları

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

/**
 * Prim değerine göre zeyil türünü belirle
 * @param {Object} extractedData - Çıkarılan veri
 * @returns {'plus'|'minus'|'zero'|null}
 */
export const calculateZeyilTypeFromPremium = (extractedData) => {
  if (!extractedData) return null;
  
  // Prim alanlarını kontrol et
  const primFields = ['prim', 'brüt_prim', 'brut_prim', 'prim_tutarı'];
  let totalPremium = 0;
  let hasPremiumValue = false;
  
  for (const field of primFields) {
    const value = extractedData[field];
    if (value !== null && value !== undefined && value !== '') {
      const numValue = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, '.'));
      if (!isNaN(numValue)) {
        totalPremium += numValue;
        hasPremiumValue = true;
      }
    }
  }
  
  if (!hasPremiumValue) return null;
  
  // Prim değerine göre kategori
  if (totalPremium === 0) return 'zero';
  if (totalPremium < 0) return 'minus';
  return 'plus';
};

/**
 * Zeyil türünü metin kaynaklarından çıkar
 * @param {string} sourceText - Zeyil hakkında metin (police_zeyil_adi, zeyil_konusu, description vb.)
 * @param {Object} zeyilTypeGroups - Tanımlı zeyil türleri
 * @returns {string|null}
 */
export const inferZeyilTypeFromText = (sourceText, zeyilTypeGroups = {}) => {
  if (!sourceText) return null;
  
  const normalizedSource = normalizeText(sourceText);
  
  // Önce özel durumlar (birden fazla kelime kombinasyonu gerektiren)
  if (normalizedSource.includes('sigortalinindegismesinedeniyleiptal') || 
      normalizedSource.includes('devirdendolayifesih') || 
      normalizedSource.includes('satis')) {
    return 'Satış';
  }
  
  if ((normalizedSource.includes('dain') && normalizedSource.includes('murtein')) || 
      (normalizedSource.includes('menfaatbilgisi') && normalizedSource.includes('degis'))) {
    const dmType = Object.keys(zeyilTypeGroups).find(k => {
      const kn = normalizeText(k);
      return kn.includes('dain') && kn.includes('murtein');
    });
    return dmType || 'Daini Mürtein Değişikliği';
  }
  
  // Dinamik eşleştirme: zeyilTypeGroups'taki tüm ana türleri ve alias'ları kontrol et
  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    const mainTypeNorm = normalizeText(mainType);
    if (mainTypeNorm && mainTypeNorm !== 'police' && normalizedSource.includes(mainTypeNorm)) {
      return mainType;
    }
    for (const alias of (aliases || [])) {
      const aliasNorm = normalizeText(alias);
      if (aliasNorm && normalizedSource.includes(aliasNorm)) {
        return mainType;
      }
    }
  }
  
  // Fallback: temel anahtar kelimeler
  if (normalizedSource.includes('iade')) return 'İade';
  if (normalizedSource.includes('tahakkuk')) return 'Tahakkuk';
  if (normalizedSource.includes('iptal')) return 'İptal';
  if (normalizedSource.includes('tecdit')) return 'Tecdit';
  
  return null;
};

/**
 * LLM'den zeyil_type (plus/minus/zero) çıkarması için prompt açıklaması
 */
export const ZEYIL_TYPE_PROMPT_DESCRIPTION = 'Zeyil türü (kategori). Sadece şunlardan biri olabilir: "plus" (Artı Primli), "minus" (Eksi Primli), "zero" (Pirimsiz). Prim tablosunda "İade Edilecek Prim" varsa "minus", prim 0.00 ise "zero", pozitif prim varsa "plus".';