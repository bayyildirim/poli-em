import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    
    const failedRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'failed' }, null, 5);
    const pendingRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, null, 10);
    const processingRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, null, 10);

    const fiveMinsAgo = Date.now() - 5 * 60 * 1000;
    const pendingCutoff = Date.now() - 3 * 60 * 1000;
    const uniqueRecords = new Map();

    [...failedRecords, ...pendingRecords, ...processingRecords]
      .filter(r => r.file_url)
      .filter(r => {
        if (r.extraction_status === 'failed') return true;
        if (!r.updated_date) return true;
        const updatedAt = new Date(r.updated_date).getTime();
        if (r.extraction_status === 'pending') return updatedAt < pendingCutoff;
        if (r.extraction_status === 'processing') return updatedAt < fiveMinsAgo;
        return false;
      })
      .forEach(r => {
        if (!uniqueRecords.has(r.id)) {
          uniqueRecords.set(r.id, r);
        }
      });

    const recordsToRetry = Array.from(uniqueRecords.values()).slice(0, 5);
    
    if (recordsToRetry.length === 0) {
      return Response.json({ message: "No incomplete records found." });
    }
    
    const results = [];
    
    for (const record of recordsToRetry) {
      console.log(`Retrying record: ${record.id} (${record.extraction_status})`);
      try {
        await base44.asServiceRole.functions.invoke('extractPdfData', {
          record_id: record.id,
          file_url: record.file_url,
          internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
        });

        results.push({ id: record.id, status: 'requeued' });
      } catch (err) {
        console.error(`Error triggering ${record.id}:`, err);
        results.push({ id: record.id, error: err.message });
      }
      
      await new Promise(r => setTimeout(r, 1500));
    }
    
    return Response.json({ processed: recordsToRetry.length, results });
  } catch (error) {
    console.error("Retry cron error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});