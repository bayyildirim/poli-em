// Poliçe türü adını branş (ana tür) adına indirger.
export const getMainPolicyTypeName = (typeName = '') => {
  const normalizedTypeName = String(typeName).trim();
  const tLower = normalizedTypeName.toLocaleLowerCase('tr-TR');

  if (
    tLower.includes('trafik') ||
    tLower.includes('karayolları motorlu araçlar') ||
    tLower.includes('zorunlu mali sorumluluk') ||
    tLower.includes('yeşil kart')
  ) return 'Trafik';
  if (tLower.includes('kasko')) return 'Kasko';
  if (tLower.includes('dask') || tLower.includes('doğal afet')) return 'DASK';
  if (tLower.includes('konut')) return 'Konut';
  if (tLower.includes('hayat')) return 'Hayat';
  if (tLower.includes('seyahat') || tLower === 's.sağlık' || tLower === 's.saglik' || tLower.startsWith('s.sağlık') || tLower.startsWith('s.saglik')) return 'Seyahat';
  if (tLower.includes('tamamlayıcı') || tLower.includes('sağlık')) return 'Sağlık';
  if (tLower.includes('işyeri')) return 'İşyeri';
  if (tLower.includes('imm') || tLower.includes('ihtiyari mali mesuliyet')) return 'İMM';
  if (tLower.includes('ferdi kaza') || tLower === 'fk') return 'FK';
  if (tLower.includes('nakliyat')) return 'Nakliyat';
  if (
    tLower.includes('mali mesuliyet') ||
    tLower.includes('mesuliyet') ||
    tLower.includes('işletme sorumluluğu') ||
    tLower.includes('sorumluluk')
  ) return 'Sorumluluk';
  return normalizedTypeName || 'Tanımsız';
};