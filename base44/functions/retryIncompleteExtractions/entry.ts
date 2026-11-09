import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const isTemporaryExtractionError = (message = '') => /rate limit|too many requests|status code 5\d\d|\b50[234]\b|bad gateway|gateway|timeout|timed out|econnreset|etimedout|socket hang up|network/i.test(String(message));

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    
    const failedRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'failed' }, null, 50);
    const pendingRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, null, 10);
    const processingRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, null, 10);
    const incompleteRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'incomplete_data' }, null, 20);

    const staleProcessingCutoff = Date.now() - 2 * 60 * 1000;
    const incompleteCutoff = Date.now() - 30 * 60 * 1000; // eksik verili kayıt: 30 dk sonra bir kez
    const pendingCutoff = Date.now() - 90 * 1000;
    const temporaryFailureCutoff = Date.now() - 5 * 60 * 1000; // 502/timeout için 5 dk
    const failedCutoff = Date.now() - 60 * 60 * 1000;
    const uniqueRecords = new Map();

    [...failedRecords, ...pendingRecords, ...processingRecords, ...incompleteRecords]
      .filter(r => r.file_url)
      .filter(r => {
        const updatedAt = new Date(r.updated_date || r.created_date || 0).getTime();
        if (r.extraction_status === 'failed') {
          if (!updatedAt) return false;
          return isTemporaryExtractionError(r.extraction_error)
            ? updatedAt < temporaryFailureCutoff
            : updatedAt < failedCutoff;
        }
        if (!r.updated_date) return true;
        if (r.extraction_status === 'pending') return updatedAt < pendingCutoff;
        if (r.extraction_status === 'processing') return updatedAt < staleProcessingCutoff;
        if (r.extraction_status === 'incomplete_data') {
          // Eksik verili kayıtlar yalnızca BİR kez otomatik denenir (sonsuz döngü/ekstra kredi olmasın)
          if (String(r.extraction_error || '').startsWith('[auto-retry]')) return false;
          return !r.updated_date || updatedAt < incompleteCutoff;
        }
        return false;
      })
      .forEach(r => {
        if (!uniqueRecords.has(r.id)) {
          uniqueRecords.set(r.id, r);
        }
      });

    const recordsToRetry = Array.from(uniqueRecords.values())
      .sort((a, b) => new Date(a.updated_date || a.created_date || 0).getTime() - new Date(b.updated_date || b.created_date || 0).getTime())
      .slice(0, 20);
    
    if (recordsToRetry.length === 0) {
      return Response.json({ message: "No incomplete records found." });
    }
    
    const results = [];
    
    for (const record of recordsToRetry) {
      console.log(`Retrying record: ${record.id} (${record.extraction_status})`);
      try {
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: 'pending',
          extraction_error: record.extraction_status === 'incomplete_data'
            ? '[auto-retry] Eksik veri tekrar denemesi sıraya alındı.'
            : 'Otomatik yeniden deneme sıraya alındı.',
          rerun_batch_id: `retry_${Date.now()}_${crypto.randomUUID()}`
        });

        results.push({ id: record.id, status: 'requeued' });
      } catch (err) {
        console.error(`Error triggering ${record.id}:`, err);
        results.push({ id: record.id, error: err.message });
      }
      
      await new Promise(r => setTimeout(r, 1000));
    }
    
    return Response.json({ processed: recordsToRetry.length, results });
  } catch (error) {
    console.error("Retry cron error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});