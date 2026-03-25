import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (user?.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
  let updated = 0;

  for (const pt of policyTypes) {
    const existing = pt.extraction_fields || [];
    const hasToplam = existing.find(f => f.key === 'toplam');
    if (hasToplam) {
      await base44.asServiceRole.entities.PolicyType.update(pt.id, {
        extraction_fields: existing.filter(f => f.key !== 'toplam')
      });
      updated++;
    }
  }

  return Response.json({ success: true, updated, total: policyTypes.length });
});