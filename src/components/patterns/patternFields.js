// Kredisiz (regex) çıkarımda kalıp tanımlanabilen standart alanlar
export const STANDARD_FIELD_OPTIONS = [
  { key: 'police_no', label: 'POLİÇE NO' },
  { key: 'dask_police_no', label: 'DASK POLİÇE NO' },
  { key: 'adi_soyadi', label: 'SİGORTALI' },
  { key: 'plaka', label: 'PLAKA' },
  { key: 'tanzim_tarihi', label: 'TANZİM TARİHİ' },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ TARİHİ' },
  { key: 'brüt_prim', label: 'BRÜT PRİM' },
  { key: 'para_birimi', label: 'PARA BİRİMİ' },
  { key: 'kur', label: 'KUR' },
  { key: 'description', label: 'AÇIKLAMA' },
  { key: 'zeyil_no', label: 'ZEYİL NO' },
  { key: 'zeyil_konusu', label: 'ZEYİL KONUSU' },
];

export const fieldLabel = (key) =>
  STANDARD_FIELD_OPTIONS.find(f => f.key === key)?.label || key;