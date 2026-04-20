import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const recordId = body.record_id;
  if (!recordId) {
    return Response.json({ error: 'record_id required' }, { status: 400 });
  }

  try {
    await base44.asServiceRole.entities.PolicyRecord.delete(recordId);
    return Response.json({ success: true, deleted_id: recordId });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});