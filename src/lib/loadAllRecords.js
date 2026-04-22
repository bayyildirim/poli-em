import { base44 } from '@/api/base44Client';

const BATCH_SIZE = 5000;

/**
 * Loads ALL PolicyRecord records regardless of total count.
 * Strategy: newest-first + oldest-first + iterative middle-range fill.
 */
export async function loadAllPolicyRecords() {
  // Step 1: newest first
  const firstBatch = await base44.entities.PolicyRecord.list('-created_date', BATCH_SIZE);
  if (firstBatch.length < BATCH_SIZE) return firstBatch;

  const seenIds = new Set(firstBatch.map(r => r.id));
  const allRecords = [...firstBatch];

  // Step 2: oldest first
  const oldestBatch = await base44.entities.PolicyRecord.list('created_date', BATCH_SIZE);
  for (const r of oldestBatch) {
    if (!seenIds.has(r.id)) { allRecords.push(r); seenIds.add(r.id); }
  }
  if (oldestBatch.length < BATCH_SIZE) return allRecords;

  // Step 3: iteratively fill the middle gap
  // Upper bound shrinks from newest-batch oldest date as we pull middle records
  let upperBound = firstBatch[firstBatch.length - 1]?.created_date;
  const lowerBound = oldestBatch[oldestBatch.length - 1]?.created_date;
  if (!upperBound || !lowerBound || upperBound <= lowerBound) return allRecords;

  for (let iter = 0; iter < 10; iter++) {
    let middleBatch;
    try {
      middleBatch = await base44.entities.PolicyRecord.filter(
        { created_date: { $gte: lowerBound, $lt: upperBound } },
        '-created_date',
        BATCH_SIZE
      );
    } catch {
      break;
    }
    if (!middleBatch || middleBatch.length === 0) break;

    let addedAny = false;
    for (const r of middleBatch) {
      if (!seenIds.has(r.id)) { allRecords.push(r); seenIds.add(r.id); addedAny = true; }
    }

    // Stop when we get a partial batch (no more records in range) or nothing new
    if (middleBatch.length < BATCH_SIZE || !addedAny) break;

    // Shrink upper bound to the oldest date in this middle batch
    const nextUpper = middleBatch[middleBatch.length - 1]?.created_date;
    if (!nextUpper || nextUpper === upperBound || nextUpper <= lowerBound) break;
    upperBound = nextUpper;
  }

  return allRecords;
}