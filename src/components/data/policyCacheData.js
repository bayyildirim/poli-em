export function stripHeavyFields(record) {
  if (!record?.extracted_data || !('_ocr_text' in record.extracted_data)) return record;
  const { _ocr_text, ...extracted_data } = record.extracted_data;
  return { ...record, extracted_data };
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