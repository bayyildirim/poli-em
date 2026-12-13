export const normalizeAuditText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

export function findSuspiciousZeyilRecords(records = []) {
  return records.filter((record) => {
    const extracted = record?.data?.extracted_data || record?.extracted_data || {};
    const docType = normalizeAuditText(record?.data?.document_type || record?.document_type || '');
    const selected = normalizeAuditText(extracted.police_zeyil_adi || '');
    const description = normalizeAuditText(extracted.description || '');

    // Sadece belge başlığı zeyil olanları işaretle: açıklama "…ZEYİLNAMESİ" / "…ZEYİL" olarak bitmeli.
    // Böylece metin içinde geçen standart "zeyilname ile ek prim talep etme hakkı" cümlesi yanlış alarm üretmez.
    const looksLikeZeyilTitle = /(?:zeyilnamesi|zeylnamesi|zeyilname|zeyil|zeyli|zeyili)$/.test(description);

    return (docType === 'police' || selected === 'police') && looksLikeZeyilTitle;
  }).map((record) => ({
    id: record.id,
    file_name: record?.data?.file_name || record?.file_name || '-',
    branch_name: record?.data?.branch_name || record?.branch_name || '-',
    company_name: record?.data?.company_name || record?.company_name || '-',
    policy_type_name: record?.data?.policy_type_name || record?.policy_type_name || '-',
    description: record?.data?.extracted_data?.description || record?.extracted_data?.description || '-',
    police_zeyil_adi: record?.data?.extracted_data?.police_zeyil_adi || record?.extracted_data?.police_zeyil_adi || '-'
  }));
}