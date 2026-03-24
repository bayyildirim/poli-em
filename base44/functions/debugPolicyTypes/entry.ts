import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const policyTypes = await base44.entities.PolicyType.list();
    
    const result = policyTypes.map(pt => ({
      name: pt.name,
      extraction_fields: pt.extraction_fields || []
    }));
    
    return Response.json({ data: result });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});