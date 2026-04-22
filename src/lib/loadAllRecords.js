import { base44 } from '@/api/base44Client';

/**
 * Loads ALL PolicyRecord records by fetching in two batches
 * (newest first + oldest first) and deduplicating.
 * The platform SDK has a max limit of ~5000 per call.
 */
export async function loadAllPolicyRecords() {
  const batch1 = await base44.entities.PolicyRecord.list('-created_date', 5000);
  
  if (batch1.length < 5000) {
    return batch1; // All records fit in one batch
  }

  // Fetch oldest-first to get records that were cut off
  const batch2 = await base44.entities.PolicyRecord.list('created_date', 5000);
  
  const existingIds = new Set(batch1.map(r => r.id));
  const extra = batch2.filter(r => !existingIds.has(r.id));
  
  return [...batch1, ...extra];
}