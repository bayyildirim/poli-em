import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  const { from_company_id, to_company_id } = body;

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    if (!from_company_id || !to_company_id) {
      return Response.json({ error: 'Missing parameters: from_company_id, to_company_id' }, { status: 400 });
    }

    // Reassign all policy types from_company_id → to_company_id
    const policyTypes = await base44.asServiceRole.entities.PolicyType.filter({ company_id: from_company_id });
    for (const pt of policyTypes) {
      await base44.asServiceRole.entities.PolicyType.update(pt.id, {
        company_id: to_company_id,
        company_name: (await base44.asServiceRole.entities.Company.filter({ id: to_company_id }))[0]?.name || pt.company_name,
      });
    }

    // Reassign all policy records from_company_id → to_company_id
    const policyRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ company_id: from_company_id });
    for (const pr of policyRecords) {
      await base44.asServiceRole.entities.PolicyRecord.update(pr.id, {
        company_id: to_company_id,
        company_name: (await base44.asServiceRole.entities.Company.filter({ id: to_company_id }))[0]?.name || pr.company_name,
      });
    }

    // Delete the duplicate company
    await base44.asServiceRole.entities.Company.delete(from_company_id);

    return Response.json({
      success: true,
      merged_policy_types: policyTypes.length,
      merged_policy_records: policyRecords.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});