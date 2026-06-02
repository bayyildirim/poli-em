export const ZEYIL_CATEGORIES = {
  plus: { label: 'Artı Primli', description: 'Prim tahakkuk eden zeyiller' },
  minus: { label: 'Eksi Primli', description: 'İade veya iptal zeyilleri' },
  zero: { label: 'Pirimsiz', description: 'Prim etkisi olmayan zeyiller' }
};

export const ZEYIL_OPTIONS = {
  plus: { label: 'Artı Primli', canonical_names: {} },
  minus: { label: 'Eksi Primli', canonical_names: {} },
  zero: { label: 'Pirimsiz', canonical_names: {} },
};

export const HIGHLIGHT_KEYS = new Set(['muafiyet', 'muafi̇yet', 'muafiyetler', 'ozel_sartlar', 'özel_şartlar', 'özel_sartlar', 'teminatlar', 'teminat', 'teminat_bilgileri']);

export const SPECIAL_GROUPS = [
  { id: 'muafiyet', label: 'Muafiyet', iconKey: 'AlertTriangle', keys: new Set(['muafiyet', 'muafi̇yet', 'muafiyetler']) },
  { id: 'ozel_sartlar', label: 'Özel Şartlar', iconKey: 'FileText', keys: new Set(['ozel_sartlar', 'özel_şartlar', 'özel_sartlar']) },
  { id: 'teminatlar', label: 'Teminatlar', iconKey: 'Shield', keys: new Set(['teminatlar', 'teminat', 'teminat_bilgileri']) },
];

export const DUPLICATE_GROUPS = [
  ['adi_soyadi', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı', 'ad_soyad', 'adı_soyadı'],
  ['plaka', 'arac_plaka', 'araç_plaka'],
  ['brüt_prim', 'brut_prim', 'prim', 'prim_tutarı'],
  ['police_no', 'policeno', 'poli̇çe_no', 'yenileme_no', 'ürün_no', 'urun_no'],
  ['muafiyet', 'muafi̇yet', 'muafiyetler'],
  ['ozel_sartlar', 'özel_şartlar', 'özel_sartlar'],
  ['teminatlar', 'teminat', 'teminat_bilgileri'],
  ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi'],
  ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi'],
];

export const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Bu belge normal bir poliçe mi, yoksa zeyilname/ek belge mi?', is_required: false },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Poliçenin tanzim/düzenlenme tarihi', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Poliçenin başlangıç tarihi', is_required: false },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Poliçe numarası', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Zeyilname numarası', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'Para birimi kodu', is_required: true },
  { key: 'kur', label: 'KUR', type: 'number', extraction_hint: 'Döviz kuru', is_required: true }
];

export const FIELD_LABELS = {
  company_name: 'ŞİRKET',
  policy_type_name: 'ANA TÜR',
  document_type: 'POLİÇE',
  zeyil_type: 'ZEYİL',
  police_zeyil_adi: 'POLİÇE/ZEYİL',
  tanzim_tarihi: 'TANZİM',
  düzenleme_tarihi: 'TANZİM',
  duzenleme_tarihi: 'TANZİM',
  baslangic_tarihi: 'BAŞLANGIÇ',
  başlangıç_tarihi: 'BAŞLANGIÇ',
  baslangıç_tarihi: 'BAŞLANGIÇ',
  başlagıç_tarihi: 'BAŞLANGIÇ',
  bitis_tarihi: 'BİTİŞ',
  bitiş_tarihi: 'BİTİŞ',
  adi_soyadi: 'SİGORTALI',
  adı_soyadı: 'SİGORTALI',
  sigortali_adi: 'SİGORTALI',
  sigortalı_adı: 'SİGORTALI',
  police_no: 'POLİÇE NO',
  policeno: 'POLİÇE NO',
  yenileme_no: 'POLİÇE NO',
  zeyil_no: 'ZEYİL NO',
  ürün_no: 'POLİÇE NO',
  urun_no: 'POLİÇE NO',
  yenileme: 'POLİÇE NO',
  zeyil: 'POLİÇE NO',
  ürünno: 'POLİÇE NO',
  urunno: 'POLİÇE NO',
  plaka: 'PLAKA',
  arac_plaka: 'PLAKA',
  araç_plaka: 'PLAKA',
  brüt_prim: 'BRÜT PRİM',
  brut_prim: 'BRÜT PRİM',
  prim: 'PRİM',
  düzenleme_tarihi: 'DÜZENLEME TARİHİ',
  duzenleme_tarihi: 'DÜZENLEME TARİHİ',
  para_birimi: 'PARA BİRİMİ',
  kur: 'KUR',
  description: 'AÇIKLAMA / TANIMLANAN BÖLGE',
};

export const POLICE_NO_VARIANTS = ['yenileme_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];

export const TEMPLATE_HIDDEN_KEYS = new Set([
  'adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı',
  'police_no', 'policeno', 'yenileme_no', 'zeyil_no', 'ürün_no', 'urun_no', 'yenileme', 'zeyil', 'ürünno', 'urunno',
  'plaka', 'arac_plaka', 'araç_plaka',
  'prim', 'brüt_prim', 'brut_prim', 'prim_tutarı',
  'tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi',
  'baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi',
  'bitis_tarihi', 'bitiş_tarihi',
  'para_birimi', 'kur'
]);

export const FIELD_COLORS = [
  'bg-slate-50/80 border-slate-200/60 hover:border-slate-300 text-slate-900',
  'bg-slate-50/60 border-slate-200/50 hover:border-slate-300 text-slate-900',
  'bg-gray-50/70 border-gray-200/50 hover:border-gray-300 text-gray-900',
  'bg-zinc-50/60 border-zinc-200/50 hover:border-zinc-300 text-zinc-900',
  'bg-neutral-50/70 border-neutral-200/50 hover:border-neutral-300 text-neutral-900',
  'bg-stone-50/60 border-stone-200/50 hover:border-stone-300 text-stone-900',
  'bg-slate-50/50 border-slate-200/40 hover:border-slate-300 text-slate-900',
  'bg-gray-50/60 border-gray-200/40 hover:border-gray-300 text-gray-900'
];