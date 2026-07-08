import { base44 } from '@/api/base44Client';

const BATCH_SIZE = 5000;

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 429 (rate limit) / 502 durumunda bekleyip tekrar dener (exponential backoff)
async function withRetry(fn, label, maxRetries = 4) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const status = e?.status || e?.response?.status;
      const msg = String(e?.message || '').toLowerCase();
      const retryable = status === 429 || status === 502 || msg.includes('rate limit') || msg.includes('429');
      if (!retryable || attempt === maxRetries) throw e;
      const delay = Math.min(800 * Math.pow(2, attempt), 8000);
      console.warn(`[loadAllPolicyRecords] ${label} ${status || ''} — ${delay}ms bekleyip tekrar deneniyor (${attempt + 1}/${maxRetries})`);
      await wait(delay);
    }
  }
  throw lastErr;
}

/**
 * Loads ALL PolicyRecord records regardless of total count.
 * Strategy: newest-first + oldest-first + middle-range.
 * Büyük istekler sıralı yapılır ve 429 alınca backoff ile tekrar denenir —
 * böylece rate limit (429) fırtınası önlenir.
 */
export async function loadAllPolicyRecords() {
  const newestFirst = await withRetry(
    () => base44.entities.PolicyRecord.list('-created_date', BATCH_SIZE),
    'newest'
  );

  const seenIds = new Set();
  const allRecords = [];
  for (const r of newestFirst) {
    if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
  }
  if (newestFirst.length < BATCH_SIZE) return allRecords;

  const oldestFirst = await withRetry(
    () => base44.entities.PolicyRecord.list('created_date', BATCH_SIZE),
    'oldest'
  );
  for (const r of oldestFirst) {
    if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
  }

  // Step 3: middle range between the two batch boundaries
  const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
  const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
  if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
    try {
      const middleBatch = await withRetry(
        () => base44.entities.PolicyRecord.filter(
          { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } },
          '-created_date',
          BATCH_SIZE
        ),
        'middle'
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

/**
 * Belirli şube(ler)e ait tamamlanmış PolicyRecord kayıtlarını yükler.
 * Hedeflerim sayfası gibi yalnızca kendi şubesinin verisine ihtiyaç duyan
 * ekranlarda tüm veritabanını çekmek yerine kullanılır — çok daha hızlıdır.
 */
export async function loadPolicyRecordsForBranches(branchIds) {
  const ids = (branchIds || []).filter(Boolean);
  if (ids.length === 0) return [];

  const seenIds = new Set();
  const allRecords = [];

  for (const branchId of ids) {
    let hasMore = true;
    let before = null;
    // Şube başına sayfalayarak çek
    while (hasMore) {
      const query = before
        ? { branch_id: branchId, extraction_status: 'completed', created_date: { $lt: before } }
        : { branch_id: branchId, extraction_status: 'completed' };
      const batch = await withRetry(
        () => base44.entities.PolicyRecord.filter(query, '-created_date', BATCH_SIZE),
        `branch ${branchId}`
      );
      for (const r of batch) {
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
      }
      hasMore = batch.length === BATCH_SIZE;
      if (hasMore) before = batch[batch.length - 1]?.created_date;
    }
  }

  return allRecords;
}