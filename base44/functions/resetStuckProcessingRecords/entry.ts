import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STUCK_THRESHOLD_MINUTES = 15;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const processingRecords = await base44.asServiceRole.entities.PolicyRecord.filter(
      { extraction_status: 'processing' },
      '-updated_date',
      100
    );

    const now = Date.now();
    const thresholdMs = STUCK_THRESHOLD_MINUTES * 60 * 1000;

    const stuckRecords = processingRecords.filter(record => {
      const updatedAt = new Date(record.updated_date).getTime();
      return (now - updatedAt) > thresholdMs;
    });

    if (stuckRecords.length === 0) {
      return Response.json({ success: true, reset: 0, message: 'Takılı kayıt bulunamadı.' });
    }

    let resetCount = 0;
    for (const record of stuckRecords) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      });
      resetCount++;
    }

    console.log(`[RESET] ${resetCount} takılı kayıt 'pending' durumuna alındı.`);
    return Response.json({ success: true, reset: resetCount });

  } catch (error) {
    console.error('resetStuckProcessingRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});