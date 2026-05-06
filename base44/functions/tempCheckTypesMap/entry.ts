import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const types = await base44.asServiceRole.entities.PolicyType.list();
  
  const uniqueTypes = [...new Set(types.map(t => t.name))].filter(Boolean).sort();
  
  const map = {};
  uniqueTypes.forEach((type, idx) => {
    map[type] = idx;
  });
  
  return Response.json({
    uniqueTypes,
    map
  });
});