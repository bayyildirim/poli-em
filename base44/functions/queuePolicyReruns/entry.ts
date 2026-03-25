import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
};

const withRateLimitRetry = async (operation, maxAttempts = 6) => {
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(1800 * (attempt + 1));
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
    const cancelOldPending = body.cancel_old_pending === true;

    if (recordIds.length === 0) {
      return Response.json({ error: 'record_ids gerekli' }, { status: 400 });
    }

    const rerunBatchId = `batch_${Date.now()}_${crypto.randomUUID()}`;
    let queued = 0;
    let failed = 0;
    let cancelled_pending = 0;

    if (cancelOldPending) {
      const pendingRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, '-updated_date', 1000));
      const pendingToCancel = pendingRecords.filter(record => !recordIds.includes(record.id));

      for (const record of pendingToCancel) {
        try {
          await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            extraction_status: 'failed',
            extraction_error: 'Yeni toplu yeniden çalıştırma ile iptal edildi.',
            rerun_batch_id: rerunBatchId
          }));
          cancelled_pending += 1;
          await wait(250);
        } catch (error) {
          console.error(`Cancel pending error for ${record.id}:`, error.message);
        }
      }
    }

    for (const recordId of recordIds) {
      try {
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(recordId, {
          extraction_status: 'pending',
          extraction_error: null,
          rerun_batch_id: rerunBatchId
        }));
        queued += 1;
        await wait(600);
      } catch (error) {
        console.error(`Queue error for ${recordId}:`, error.message);
        failed += 1;
      }
    }

    return Response.json({ success: true, queued, failed, cancelled_pending, rerun_batch_id: rerunBatchId });
  } catch (error) {
    console.error('queuePolicyReruns error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});