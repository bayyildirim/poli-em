import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STUCK_THRESHOLD_MINUTES = 5;

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const withRetry = async (fn, attempts = 5) => {
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (e) {
      if (i === attempts - 1) throw e;
      await wait(2000 * (i + 1));
    }
  }
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const [processingRecords, failedRecords] = await Promise.all([
      withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 100)),
      withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'failed' }, '-updated_date', 100))
    ]);

    const now = Date.now();
    const thresholdMs = STUCK_THRESHOLD_MINUTES * 60 * 1000;

    const stuckProcessing = processingRecords.filter(record => {
      const updatedAt = new Date(record.updated_date).getTime();
      return (now - updatedAt) > thresholdMs;
    });

    const stuckRecords = [...stuckProcessing, ...failedRecords];

    if (stuckRecords.length === 0) {
      return Response.json({ success: true, reset: 0, message: 'Takılı kayıt bulunamadı.' });
    }

    let resetCount = 0;
    for (const record of stuckRecords) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      }));
      await wait(300);
      resetCount++;
    }

    console.log(`[RESET] ${resetCount} takılı kayıt 'pending' durumuna alındı.`);
    return Response.json({ success: true, reset: resetCount });

  } catch (error) {
    console.error('resetStuckProcessingRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});