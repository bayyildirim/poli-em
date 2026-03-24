import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  const { from_policy_type_id, to_policy_type_id } = body;

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Unauthorized' }, { status: 403 });
    }

    if (!from_policy_type_id || !to_policy_type_id) {
      return Response.json({ error: 'Eksik parametreler' }, { status: 400 });
    }

    // Get both policy types
    const fromTypes = await base44.asServiceRole.entities.PolicyType.filter({ id: from_policy_type_id });
    const toTypes = await base44.asServiceRole.entities.PolicyType.filter({ id: to_policy_type_id });

    if (!fromTypes[0] || !toTypes[0]) {
      return Response.json({ error: 'Poliçe türü bulunamadı' }, { status: 404 });
    }

    const fromType = fromTypes[0];
    const toType = toTypes[0];

    // Update all records pointing to fromType to toType
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({ policy_type_id: from_policy_type_id });
    for (const record of records) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        policy_type_id: to_policy_type_id,
        policy_type_name: toType.name
      });
    }

    // Delete the old policy type
    await base44.asServiceRole.entities.PolicyType.delete(from_policy_type_id);

    return Response.json({ success: true, merged_records: records.length });

  } catch (error) {
    console.error('Merge error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});