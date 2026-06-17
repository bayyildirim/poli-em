import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
};

const withRateLimitRetry = async (operation, maxAttempts = 8) => {
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(2200 * (attempt + 1));
    }
  }

  throw lastError;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!['admin', 'operator'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body = {};
    try {
      body = await req.json();
    } catch (_) {}

    const recordIds = Array.isArray(body.record_ids)
      ? [...new Set(body.record_ids.filter(Boolean))]
      : [];
    const forceRequeuePending = body.force_requeue_pending === true;

    if (recordIds.length === 0) {
      return Response.json({ error: 'record_ids gerekli' }, { status: 400 });
    }

    const rerunBatchId = `batch_${Date.now()}_${crypto.randomUUID()}`;
    let queued = 0;
    let failed = 0;

    const stalePendingCutoff = Date.now() - 90 * 1000;
    // Kayıtları tek sorguda (paralel yerine toplu) çek — tek tek beklemeyi ortadan kaldırır
    const currentRecords = [];
    const FETCH_CHUNK = 50;
    for (let i = 0; i < recordIds.length; i += FETCH_CHUNK) {
      const chunk = recordIds.slice(i, i + FETCH_CHUNK);
      try {
        const fetched = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ id: { $in: chunk } }, null, FETCH_CHUNK));
        const byId = new Map((fetched || []).map(r => [r.id, r]));
        chunk.forEach(id => currentRecords.push(byId.get(id) || null));
      } catch (error) {
        console.error(`Fetch error for chunk:`, error.message);
        chunk.forEach(() => currentRecords.push(null));
      }
    }

    const recordsToQueue = currentRecords.filter(record => {
      if (!record) {
        return false;
      }

      if (record.extraction_status !== 'pending') {
        return true;
      }

      const updatedAt = new Date(record.updated_date || record.created_date || 0).getTime();
      return forceRequeuePending || updatedAt < stalePendingCutoff;
    });
    failed += currentRecords.filter(record => !record).length;

    for (const record of recordsToQueue) {
      try {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: 'pending',
          extraction_error: null,
          rerun_batch_id: rerunBatchId
        }));
        queued += 1;
        await wait(150);
      } catch (error) {
        console.error(`Queue error for ${record.id}:`, error.message);
        failed += 1;
      }
    }

    return Response.json({ success: true, queued, failed, rerun_batch_id: rerunBatchId });
  } catch (error) {
    console.error('queuePolicyReruns error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});