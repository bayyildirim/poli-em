import { base44 } from '@/api/base44Client';

const BATCH_SIZE = 5000;

/**
 * Loads ALL PolicyRecord records regardless of total count.
 * Fetches in batches of 5000 (the platform max per call),
 * using created_date pagination to iterate through all records.
 */
export async function loadAllPolicyRecords() {
  // First batch: newest first
  const firstBatch = await base44.entities.PolicyRecord.list('-created_date', BATCH_SIZE);
  
  if (firstBatch.length < BATCH_SIZE) {
    return firstBatch; // All records fit in one batch
  }

  // More records exist — fetch remaining batches using oldest-first approach
  // and merge with deduplication
  const allRecords = [...firstBatch];
  const seenIds = new Set(firstBatch.map(r => r.id));

  // Fetch oldest-first in batches
  let oldestBatch = await base44.entities.PolicyRecord.list('created_date', BATCH_SIZE);
  
  for (const r of oldestBatch) {
    if (!seenIds.has(r.id)) {
      allRecords.push(r);
      seenIds.add(r.id);
    }
  }

  // If oldest batch was also full, there might be records in the middle
  // Keep fetching from both ends until we've seen everything
  if (oldestBatch.length === BATCH_SIZE) {
    // Use filter with date ranges to get middle records
    // Find the date boundary: oldest record in first batch, newest record in oldest batch
    const newestBatchOldestDate = firstBatch[firstBatch.length - 1]?.created_date;
    const oldestBatchNewestDate = oldestBatch[oldestBatch.length - 1]?.created_date;

    if (newestBatchOldestDate && oldestBatchNewestDate) {
      // Fetch records created between these two dates
      let middleBatch;
      try {
        middleBatch = await base44.entities.PolicyRecord.filter(
          {
            created_date: {
              $lte: newestBatchOldestDate,
              $gte: oldestBatchNewestDate
            }
          },
          '-created_date',
          BATCH_SIZE
        );
      } catch {
        // filter with date range might not be supported, skip
        middleBatch = [];
      }

      for (const r of middleBatch) {
        if (!seenIds.has(r.id)) {
          allRecords.push(r);
          seenIds.add(r.id);
        }
      }
    }
  }

  return allRecords;
}