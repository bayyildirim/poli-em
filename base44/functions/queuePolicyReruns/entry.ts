import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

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

    if (recordIds.length === 0) {
      return Response.json({ error: 'record_ids gerekli' }, { status: 400 });
    }

    const rerunBatchId = `batch_${Date.now()}_${crypto.randomUUID()}`;
    let queued = 0;
    let failed = 0;

    for (const recordId of recordIds) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.update(recordId, {
          extraction_status: 'pending',
          extraction_error: null,
          rerun_batch_id: rerunBatchId
        });
        queued += 1;
        await new Promise(resolve => setTimeout(resolve, 120));
      } catch (error) {
        console.error(`Queue error for ${recordId}:`, error.message);
        failed += 1;
      }
    }

    return Response.json({ success: true, queued, failed, rerun_batch_id: rerunBatchId });
  } catch (error) {
    console.error('queuePolicyReruns error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});