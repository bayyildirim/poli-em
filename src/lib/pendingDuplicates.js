/**
 * Aynı poliçe numarası üzerinden mükerrer olarak işaretlenmiş ama henüz silinmemiş
 * (onay bekleyen) kayıtları bulur. Eşleşen orijinal kaydı silinmiş olanlar artık
 * mükerrer sayılmaz ve listeye girmez.
 */
// Aynı belge türü + aynı zeyil numarası olmayan kayıtlar mükerrer sayılmaz.
const zeyilKey = (record) => {
  const digits = String(record.extracted_data?.zeyil_no ?? '').replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (record.document_type === 'Poliçe') return '0';
  return digits || '';
};

const isSameDocumentRole = (a, b) =>
  (a.document_type || null) === (b.document_type || null) && zeyilKey(a) === zeyilKey(b);

export function findOriginalForDuplicate(record, records, byId) {
  const map = byId || new Map(records.map(r => [r.id, r]));
  const dupOf = record.extracted_data?._duplicate_of;
  if (dupOf && map.has(dupOf)) {
    const found = map.get(dupOf);
    if (isSameDocumentRole(record, found)) return found;
  }

  const pno = record.extracted_data?._duplicate_police_no || record.extracted_data?.police_no;
  if (!pno) return null;
  return records.find(o =>
    o.id !== record.id &&
    !o.extracted_data?._duplicate_of &&
    o.extraction_status !== 'duplicate' &&
    o.extracted_data?.police_no === pno &&
    isSameDocumentRole(record, o)
  ) || null;
}

export function getPendingDuplicates(records = []) {
  const byId = new Map(records.map(r => [r.id, r]));
  return records.filter(r =>
    (r.extracted_data?._duplicate_of || r.extracted_data?._duplicate_police_no) &&
    r.extraction_status !== 'duplicate' &&
    findOriginalForDuplicate(r, records, byId)
  );
}