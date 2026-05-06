import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const types = await base44.asServiceRole.entities.PolicyType.list();
  
  const t = types.map(t => ({ id: t.id, name: t.name, nameHex: t.name.split('').map(c => c.charCodeAt(0).toString(16)).join(' ') }));
  return Response.json(t);
});