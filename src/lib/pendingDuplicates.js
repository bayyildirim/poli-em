/**
 * Aynı poliçe numarası üzerinden mükerrer olarak işaretlenmiş ama henüz silinmemiş
 * (onay bekleyen) kayıtları bulur. Eşleşen orijinal kaydı silinmiş olanlar artık
 * mükerrer sayılmaz ve listeye girmez.
 */
export function findOriginalForDuplicate(record, records, byId) {
  const map = byId || new Map(records.map(r => [r.id, r]));
  const dupOf = record.extracted_data?._duplicate_of;
  if (dupOf && map.has(dupOf)) return map.get(dupOf);

  const pno = record.extracted_data?._duplicate_police_no || record.extracted_data?.police_no;
  if (!pno) return null;
  return records.find(o =>
    o.id !== record.id &&
    !o.extracted_data?._duplicate_of &&
    o.extracted_data?.police_no === pno
  ) || null;
}

export function getPendingDuplicates(records = []) {
  const byId = new Map(records.map(r => [r.id, r]));
  return records.filter(r =>
    (r.extracted_data?._duplicate_of || r.extracted_data?._duplicate_police_no) &&
    findOriginalForDuplicate(r, records, byId)
  );
}