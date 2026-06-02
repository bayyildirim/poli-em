export const STATUS_CONFIG = {
  completed: { label: 'Ok', icon: 'CheckCircle', color: 'text-green-600', bg: 'bg-green-100' },
  processing: { label: 'İşleniyor', icon: 'Loader2', color: 'text-blue-600', bg: 'bg-blue-100', spin: true },
  pending: { label: 'Bekliyor', icon: 'Clock', color: 'text-amber-500', bg: 'bg-amber-100' },
  pending_type: { label: 'Tür Bek', icon: 'Clock', color: 'text-purple-500', bg: 'bg-purple-100' },
  failed: { label: 'Hatalı', icon: 'AlertCircle', color: 'text-red-500', bg: 'bg-red-100' },
  duplicate: { label: 'Mükerrer', icon: 'AlertCircle', color: 'text-slate-500', bg: 'bg-slate-200' },
};

export const DEFAULT_COLUMN_GROUPS = {
  'POLİÇE': ['document_type'],
  'ZEYİL': ['zeyil_type'],
  'TANZİM': ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi'],
  'BAŞLANGIÇ': ['baslangic_tarihi', 'başlangiç_tari̇hi̇_', 'başlangıç_tarihi'],
  'SİGORTALI': ['adi_soyadi', 'sigortali_adi', 'ad_soyad'],
  'POLİÇE NO': ['police_no', 'poli̇çe_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'],
  'PLAKA': ['plaka', 'arac_plaka'],
  'BRÜT PRİM': ['prim', 'bürüt_prim', 'prim_tutari', 'brüt_prim', 'bürt_prim', 'prim_tutarı']
};

export const DEFAULT_VISIBLE_COLUMNS = [
  'file_name',
  'folder_name',
  'branch_name',
  'company_name',
  { label: 'AÇIKLAMA', subColumns: ['description'] },
  'policy_type_name',
  { label: 'BELGE TÜRÜ', subColumns: ['document_type'] },
  { label: 'ZEYİL TÜRÜ', subColumns: ['zeyil_type'] },
  { label: 'TANZİM', subColumns: ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi'] },
  { label: 'BAŞLANGIÇ', subColumns: ['baslangic_tarihi', 'başlangiç_tari̇hi̇_', 'başlangıç_tarihi'] },
  { label: 'SİGORTALI', subColumns: ['adi_soyadi', 'sigortali_adi', 'ad_soyad'] },
  { label: 'POLİÇE NO', subColumns: ['police_no', 'poli̇çe_no', 'yenileme_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'] },
  { label: 'Z.NO', subColumns: ['zeyil_no'] },
  { label: 'PLAKA', subColumns: ['plaka', 'arac_plaka'] },
  { label: 'BRÜT PRİM', subColumns: ['prim', 'bürüt_prim', 'prim_tutari', 'brüt_prim', 'bürt_prim', 'prim_tutarı'] },
  { label: 'PARA BİRİMİ', subColumns: ['para_birimi'] },
  { label: 'KUR', subColumns: ['kur'] }
];