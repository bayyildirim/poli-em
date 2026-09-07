import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { isReadVolumeError, stripHeavyFields } from '@/components/data/policyCacheData';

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
  const previous = new Map((cached || []).map(r => [r.id, r]));
  const rows = new Map();
  let skip = 0;
  while (true) {
    const batch = await withRetry(() => base44.entities.PolicyRecord.list(
      'id', BATCH_SIZE, skip, Array.isArray(cached) ? ['id', 'updated_date'] : undefined
    ), `batch@${skip}`);
    batch.forEach(r => rows.set(r.id, r));
    skip += batch.length;
    if (batch.length < BATCH_SIZE) break;
  }
  if (!Array.isArray(cached)) return [...rows.values()].map(stripHeavyFields)
    .sort((a, b) => String(b.created_date).localeCompare(String(a.created_date)));
  const changedIds = [...rows.values()].filter(r =>
    !previous.has(r.id) || !r.updated_date || previous.get(r.id).updated_date !== r.updated_date
  ).map(r => r.id);
  const merged = new Map([...previous].filter(([id]) => rows.has(id)));
  for (let i = 0; i < changedIds.length; i += 200) {
    const ids = changedIds.slice(i, i + 200);
    const batch = await withRetry(() => base44.entities.PolicyRecord.filter(
      { id: { $in: ids } }, 'id', ids.length
    ), `changed@${i}`);
    ids.forEach(id => merged.delete(id));
    batch.forEach(r => merged.set(r.id, stripHeavyFields(r)));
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