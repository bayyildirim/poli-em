import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    let skip = 0;
    const ankaraRecords = [];
    while(true) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list(null, 1000, skip);
      if (batch.length === 0) break;
      for (const r of batch) {
        if (r.company_name && r.company_name.toUpperCase().includes('ANKARA')) {
          ankaraRecords.push({ id: r.id, used: r.used_template_number });
        }
      }
      skip += 1000;
    }
    
    return Response.json({ ankaraRecords });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});