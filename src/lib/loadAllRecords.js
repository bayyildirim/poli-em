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
 * Strategy: skip-based pagination (list supports skip param).
 * created_date $lt/$gte karşılaştırma operatörleri datetime alanlarında
 * güvenilir çalışmadığı için (önceki deneme: dead-end), skip kullanılır.
 * Skip büyük offset'lerde yavaşlar ama bu uygulama için kayıt sayısı makul.
 */
export async function loadAllPolicyRecords() {
  const seenIds = new Set();
  const allRecords = [];
  let skip = 0;

  while (true) {
    const batch = await withRetry(
      () => base44.entities.PolicyRecord.list('-created_date', BATCH_SIZE, skip),
      `batch@${skip}`
    );
    for (const r of batch) {
      if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
    }
    skip += batch.length;
    if (batch.length < BATCH_SIZE) break;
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
    let skip = 0;
    let hasMore = true;
    while (hasMore) {
      const batch = await withRetry(
        () => base44.entities.PolicyRecord.filter(
          { branch_id: branchId, extraction_status: 'completed' },
          '-created_date',
          BATCH_SIZE,
          skip
        ),
        `branch ${branchId}@${skip}`
      );
      for (const r of batch) {
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
      }
      skip += batch.length;
      hasMore = batch.length === BATCH_SIZE;
    }
  }

  return allRecords;
}