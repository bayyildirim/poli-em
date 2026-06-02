// Helper: Prim sıfır olan zeyilleri "Pirimsiz" olarak işaretle
export const checkAndMarkZeroPremiumZeyil = (normalizedData) => {
  if (!normalizedData) return;
  
  const primVals = ['brüt_prim', 'prim', 'prim_tutarı']
    .map(k => normalizedData[k])
    .filter(v => v != null);
  
  if (primVals.length === 0) return;
  
  const allZero = primVals.every(p => p === 0 || p === '0' || p === '0.00');
  if (!allZero) return;
  
  // Zeyil belgesi ve tüm primler 0 ise "Pirimsiz" yaz
  const isZeyil = normalizedData.police_zeyil_adi && 
    normalizedData.police_zeyil_adi.toLowerCase() !== 'poliçe' && 
    normalizedData.police_zeyil_adi.toLowerCase() !== 'police';
  
  if (isZeyil) {
    normalizedData.police_zeyil_adi = 'Pirimsiz';
  }
};