// Zeyil türü (plus/minus/zero) tespit utility'leri
import { normalizeText } from './pdfEncodingFixes.js';

export const calculateZeyilTypeFromPremium = (extractedData) => {
  if (!extractedData) return null;
  
  const primFields = ['prim', 'brüt_prim', 'brut_prim', 'prim_tutarı', 'net_prim'];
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
  
  // İade/iptal kelimeleri varsa negatife çevir
  const fullText = JSON.stringify(extractedData).toLocaleLowerCase('tr-TR');
  const hasIade = fullText.includes('iade') || fullText.includes('iptal') || 
                  fullText.includes('devir') || fullText.includes('fesih');
  if (hasIade && totalPremium > 0) totalPremium = -Math.abs(totalPremium);
  
  if (totalPremium === 0) return 'zero';
  if (totalPremium < 0) return 'minus';
  return 'plus';
};

export const inferZeyilTypeFromText = (sourceText, zeyilTypeGroups = {}) => {
  if (!sourceText) return null;
  
  const normalizedSource = normalizeText(sourceText);
  
  // Özel durumlar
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
  
  // Dinamik eşleştirme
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
  
  // Fallback
  if (normalizedSource.includes('iade')) return 'İade';
  if (normalizedSource.includes('tahakkuk')) return 'Tahakkuk';
  if (normalizedSource.includes('iptal')) return 'İptal';
  if (normalizedSource.includes('tecdit')) return 'Tecdit';
  
  return null;
};

export const determineZeyilType = (extractedData, documentType, zeyilTypeGroups = {}) => {
  if (documentType !== 'Zeyil') return null;
  
  // Önce prim değerinden hesapla (en güvenilir)
  const fromPremium = calculateZeyilTypeFromPremium(extractedData);
  if (fromPremium) return fromPremium;
  
  // Sonra metinden çıkar
  const sourceText = extractedData.police_zeyil_adi || extractedData.zeyil_konusu || '';
  const fromText = inferZeyilTypeFromText(sourceText, zeyilTypeGroups);
  if (fromText && ['plus', 'minus', 'zero'].includes(fromText)) return fromText;
  
  return null;
};