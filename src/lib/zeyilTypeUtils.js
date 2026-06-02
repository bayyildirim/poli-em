// Zeyil türü hesaplama utility fonksiyonu
export const calculateZeyilTypeFromPremium = (normalizedData, derivedDocumentType) => {
  if (derivedDocumentType !== 'Zeyil') return null;
  
  const brutPrim = normalizedData['brüt_prim'] || normalizedData['prim'] || normalizedData['prim_tutarı'];
  if (typeof brutPrim === 'number') {
    return brutPrim === 0 ? 'zero' : (brutPrim < 0 ? 'minus' : 'plus');
  }
  return 'zero';
};