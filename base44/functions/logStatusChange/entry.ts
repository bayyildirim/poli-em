import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json();

    const eventType = body?.event?.type;
    if (eventType !== 'update') {
      return Response.json({ skipped: true, reason: 'Not an update event' });
    }

    const changedFields = Array.isArray(body?.changed_fields) ? body.changed_fields : [];
    if (!changedFields.includes('extraction_status')) {
      return Response.json({ skipped: true, reason: 'extraction_status not changed' });
    }

    const data = body?.data;
    const oldData = body?.old_data;
    if (!data || !oldData) {
      return Response.json({ skipped: true, reason: 'Missing data or old_data' });
    }

    const oldStatus = oldData.extraction_status || 'unknown';
    const newStatus = data.extraction_status || 'unknown';

    if (oldStatus === newStatus) {
      return Response.json({ skipped: true, reason: 'Status unchanged' });
    }

    await base44.asServiceRole.entities.StatusChangeLog.create({
      record_id: body.event.entity_id,
      old_status: oldStatus,
      new_status: newStatus,
      file_name: data.file_name || '',
      company_name: data.company_name || '',
      branch_name: data.branch_name || '',
      trigger_source: 'auto'
    });

    return Response.json({ success: true, old_status: oldStatus, new_status: newStatus });
  } catch (error) {
    console.error('logStatusChange error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});