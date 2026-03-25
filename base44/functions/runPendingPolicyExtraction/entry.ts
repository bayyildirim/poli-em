import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    let body = {};
    try {
      body = await req.json();
    } catch (_) {}

    const recordId = body?.event?.entity_id;

    if (!recordId) {
      return Response.json({ skipped: true, reason: 'No automation payload' });
    }

    const records = body?.payload_too_large || !body?.data
      ? await base44.asServiceRole.entities.PolicyRecord.filter({ id: recordId }, null, 1)
      : [body.data];

    const record = records[0];

    if (!record) {
      return Response.json({ skipped: true, reason: 'Record not found', record_id: recordId });
    }

    if (record.extraction_status !== 'pending') {
      return Response.json({ skipped: true, reason: 'Status is not pending', record_id: recordId });
    }

    if (!record.file_url) {
      await base44.asServiceRole.entities.PolicyRecord.update(recordId, {
        extraction_status: 'failed',
        extraction_error: 'Dosya bulunamadı'
      });
      return Response.json({ skipped: true, reason: 'Missing file_url', record_id: recordId });
    }

    try {
      const response = await base44.asServiceRole.functions.invoke('extractPdfData', {
        record_id: record.id,
        file_url: record.file_url,
        policy_type_id: record.policy_type_id,
        internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
      });

      return Response.json({
        success: true,
        record_id: record.id,
        result: response?.data || null
      });
    } catch (invokeError) {
      console.error('extractPdfData invoke error:', invokeError?.response?.data || invokeError.message);
      return Response.json({
        success: false,
        record_id: record.id,
        error: invokeError?.response?.data?.error || invokeError.message,
        details: invokeError?.response?.data || null
      });
    }
  } catch (error) {
    console.error('runPendingPolicyExtraction error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});