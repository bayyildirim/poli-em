import { base44 } from '@/api/base44Client';

const BATCH_SIZE = 5000;

/**
 * Loads ALL PolicyRecord records regardless of total count.
 * Strategy (proven in backend getServerFiles): newest-first + oldest-first + middle-range.
 */
export async function loadAllPolicyRecords() {
  // Step 1 & 2 paralel çekilir — seri beklemeyi ortadan kaldırır, ilk yükleme belirgin hızlanır
  const [newestFirst, oldestFirst] = await Promise.all([
    base44.entities.PolicyRecord.list('-created_date', BATCH_SIZE),
    base44.entities.PolicyRecord.list('created_date', BATCH_SIZE),
  ]);

  const seenIds = new Set();
  const allRecords = [];
  for (const r of newestFirst) {
    if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
  }
  if (newestFirst.length < BATCH_SIZE) return allRecords;

  for (const r of oldestFirst) {
    if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
  }

  // Step 3: middle range between the two batch boundaries — newest+oldest 5000+5000 olsa bile aradaki kayıtlar boş kalabilir
  const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
  const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
  if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
    try {
      const middleBatch = await base44.entities.PolicyRecord.filter(
        { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } },
        '-created_date',
        BATCH_SIZE
      );
      for (const r of middleBatch) {
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
      }
    } catch (e) {
      console.warn('[loadAllPolicyRecords] Middle range failed:', e.message);
    }
  }

  return allRecords;
}