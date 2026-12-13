import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { isReadVolumeError, stripHeavyFields, markPolicyRecordsSynced, POLICY_LIST_FIELDS } from '@/components/data/policyCacheData';

const BATCH_SIZE = 5000;
const PARALLEL_BATCHES = 3;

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
      if (isReadVolumeError(e) || !retryable || attempt === maxRetries) throw e;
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
// Önbellek varsa önce yalnızca kimlik + güncelleme zamanı okunur.
// Tarih karşılaştırmalı sunucu filtreleri kullanılmaz; değişiklik yerelde bulunur.
async function syncPolicyRecords() {
  const cached = queryClientInstance.getQueryData(['policyRecords']);
  const hasCachedList = Array.isArray(cached) && cached.length > 0;
  const fields = hasCachedList ? ['id', 'updated_date'] : POLICY_LIST_FIELDS;
  const previous = new Map((cached || []).map(r => [r.id, r]));
  const rows = new Map();

  const fetchBatch = (skipOffset) => withRetry(
    () => base44.entities.PolicyRecord.list('id', BATCH_SIZE, skipOffset, fields),
    `batch@${skipOffset}`
  );

  // Toplam sayıyı ve ilk 5.000 kaydı paralel çek; kalan sayfaları paralel gruplar halinde indir
  const [totalCount, firstBatch] = await Promise.all([
    withRetry(() => base44.entities.PolicyRecord.count({}), 'count'),
    fetchBatch(0),
  ]);
  firstBatch.forEach(r => rows.set(r.id, r));

  let nextSkip = firstBatch.length;
  let lastBatchLen = firstBatch.length;

  if (firstBatch.length === BATCH_SIZE && totalCount > BATCH_SIZE) {
    const offsets = [];
    for (let s = BATCH_SIZE; s < totalCount; s += BATCH_SIZE) offsets.push(s);
    for (let i = 0; i < offsets.length; i += PARALLEL_BATCHES) {
      const group = offsets.slice(i, i + PARALLEL_BATCHES);
      const results = await Promise.all(group.map(fetchBatch));
      results.forEach(batch => batch.forEach(r => rows.set(r.id, r)));
      const lastInGroup = results[results.length - 1] || [];
      lastBatchLen = lastInGroup.length;
      nextSkip = group[group.length - 1] + lastInGroup.length;
    }
  }

  // Tarama sırasında yeni kayıt eklendiyse kuyruk sonunu tamamla
  while (lastBatchLen === BATCH_SIZE) {
    const tail = await fetchBatch(nextSkip);
    tail.forEach(r => rows.set(r.id, r));
    nextSkip += tail.length;
    lastBatchLen = tail.length;
  }

  if (!hasCachedList) {
    markPolicyRecordsSynced();
    return [...rows.values()].map(stripHeavyFields)
      .sort((a, b) => String(b.created_date).localeCompare(String(a.created_date)));
  }

  const changedIds = [...rows.values()].filter(r =>
    !previous.has(r.id) || !r.updated_date || previous.get(r.id).updated_date !== r.updated_date
  ).map(r => r.id);
  const merged = new Map([...previous].filter(([id]) => rows.has(id)));

  const idChunks = [];
  for (let i = 0; i < changedIds.length; i += 200) idChunks.push(changedIds.slice(i, i + 200));
  for (let i = 0; i < idChunks.length; i += PARALLEL_BATCHES) {
    const group = idChunks.slice(i, i + PARALLEL_BATCHES);
    const batches = await Promise.all(
      group.map((ids, idx) => withRetry(
        () => base44.entities.PolicyRecord.filter({ id: { $in: ids } }, 'id', ids.length, 0, POLICY_LIST_FIELDS),
        `changed@${i + idx}`
      ))
    );
    group.forEach((ids, idx) => {
      ids.forEach(id => merged.delete(id));
      batches[idx].forEach(r => merged.set(r.id, stripHeavyFields(r)));
    });
  }

  // Okuma sırasında gelen canlı güncellemeleri ve silmeleri kaybetme.
  const latest = queryClientInstance.getQueryData(['policyRecords']);
  if (Array.isArray(latest) && latest !== cached) {
    const live = new Map(latest.map(r => [r.id, r]));
    previous.forEach((r, id) => { if (!live.has(id)) merged.delete(id); });
    live.forEach((r, id) => {
      if (r !== previous.get(id) && (!merged.has(id) || String(r.updated_date || '') >= String(merged.get(id).updated_date || '')))
        merged.set(id, stripHeavyFields(r));
    });
  }
  markPolicyRecordsSynced();
  return [...merged.values()].sort((a, b) => String(b.created_date).localeCompare(String(a.created_date)));
}

let policyLoadInFlight;
export function loadAllPolicyRecords() {
  if (!policyLoadInFlight) policyLoadInFlight = syncPolicyRecords().finally(() => { policyLoadInFlight = null; });
  return policyLoadInFlight;
}

export async function refreshPolicyRecord(id) {
  const records = await base44.entities.PolicyRecord.filter({ id }, null, 1);
  const fresh = records[0] && stripHeavyFields(records[0]);
  queryClientInstance.setQueryData(['policyRecords'], previous => {
    if (!Array.isArray(previous)) return previous;
    if (!fresh) return previous.filter(r => r.id !== id);
    return previous.some(r => r.id === id)
      ? previous.map(r => r.id === id ? fresh : r)
      : [fresh, ...previous];
  });
  return fresh;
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
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(stripHeavyFields(r)); }
      }
      skip += batch.length;
      hasMore = batch.length === BATCH_SIZE;
    }
  }

  return allRecords;
}