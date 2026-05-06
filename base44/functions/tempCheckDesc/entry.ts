import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const t = await base44.asServiceRole.entities.PolicyTemplate.filter({ template_number: 'HEP-TRAFIK-ZEYIL-001' });
  if (t.length > 0) {
    return Response.json({
      desc: t[0].extracted_data?.description,
      hex: t[0].extracted_data?.description.split('').map(c => c.charCodeAt(0).toString(16)).join(' ')
    });
  }
  return Response.json({ error: "not found" });
});