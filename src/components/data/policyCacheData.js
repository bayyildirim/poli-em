// Liste, Dashboard, Raporlar, Kota ve Detay standart alanlarının kullandığı tüm sütunlar
// (_ocr_text, _ai_insights, ozel_sartlar, teminatlar, muafiyet gibi ~27 MB'lık metin blokları hariç)
export const POLICY_LIST_FIELDS = [
  'id', 'created_date', 'updated_date',
  'branch_id', 'branch_name',
  'company_id', 'company_name',
  'policy_type_id', 'policy_type_name',
  'file_name', 'folder_path', 'file_url', 'template_file_url',
  'document_type', 'zeyil_type',
  'extraction_status', 'extraction_error',
  'uploaded_by', 'used_template_number', 'template_number', 'is_approved_template', 'ai_prompt',
  'extracted_data.description',
  'extracted_data.police_zeyil_adi',
  'extracted_data.zeyil_konusu',
  'extracted_data.zeyil_tipi',
  'extracted_data.tanzim_tarihi',
  'extracted_data.duzenleme_tarihi',
  'extracted_data.düzenleme_tarihi',
  'extracted_data.baslangic_tarihi',
  'extracted_data.başlangıç_tarihi',
  'extracted_data.baslangıç_tarihi',
  'extracted_data.başlangic_tarihi',
  'extracted_data.bitis_tarihi',
  'extracted_data.bitiş_tarihi',
  'extracted_data.adi_soyadi',
  'extracted_data.adı_soyadı',
  'extracted_data.sigortali_adi',
  'extracted_data.sigortalı_adı',
  'extracted_data.sigortalı_adi',
  'extracted_data.ad_soyad',
  'extracted_data.police_no',
  'extracted_data.policeno',
  'extracted_data.poli̇çe_no',
  'extracted_data.yenileme_no',
  'extracted_data.yenileme',
  'extracted_data.urun_no',
  'extracted_data.ürün_no',
  'extracted_data.urunno',
  'extracted_data.ürünno',
  'extracted_data.dask_police_no',
  'extracted_data.zeyil_no',
  'extracted_data.zeyil',
  'extracted_data.plaka',
  'extracted_data.arac_plaka',
  'extracted_data.araç_plaka',
  'extracted_data.brut_prim',
  'extracted_data.brüt_prim',
  'extracted_data.prim',
  'extracted_data.prim_tutarı',
  'extracted_data.net_prim',
  'extracted_data.para_birimi',
  'extracted_data.kur',
  'extracted_data.kur_source',
  'extracted_data.kur_date',
  'extracted_data.kur_requested_date',
  'extracted_data.ayakta_hak_sayisi',
  'extracted_data._manual_fields',
  'extracted_data._auto_filled',
  'extracted_data._auto_assigned_document_type',
  'extracted_data._is_bilgilendirme',
  'extracted_data._is_teklif',
  'extracted_data._duplicate_of',
  'extracted_data._duplicate_police_no',
];

const HEAVY_EXTRACTED_KEYS = [
  '_ocr_text',
  '_ai_insights',
  'ozel_sartlar',
  'özel_şartlar',
  'özel_sartlar',
  'teminatlar',
  'teminat',
  'teminat_bilgileri',
  'muafiyet',
  'muafi̇yet',
  'muafiyetler',
  'indirimler',
];

export function stripHeavyFields(record) {
  const ed = record?.extracted_data;
  if (!ed) return record;
  let hasHeavy = false;
  for (let i = 0; i < HEAVY_EXTRACTED_KEYS.length; i++) {
    if (HEAVY_EXTRACTED_KEYS[i] in ed) { hasHeavy = true; break; }
  }
  if (!hasHeavy) return record;
  const cleaned = { ...ed };
  for (let i = 0; i < HEAVY_EXTRACTED_KEYS.length; i++) {
    delete cleaned[HEAVY_EXTRACTED_KEYS[i]];
  }
  return { ...record, extracted_data: cleaned };
}

export function isReadVolumeError(error) {
  const text = `${error?.message || ''} ${error?.response?.data?.error || ''}`.toLowerCase();
  return text.includes('read traffic volume') || text.includes('read volume');
}

let syncedThisSession = false;
export function hasPolicyRecordsSynced() {
  return syncedThisSession;
}
export function markPolicyRecordsSynced() {
  syncedThisSession = true;
}