import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const templates = await base44.asServiceRole.entities.PolicyTemplate.list(null, 1000);
    let countTemp = 0;
    let countFinal = 0;
    let other = 0;

    for (const t of templates) {
      if (t.template_number?.startsWith('TEMP-')) countTemp++;
      else if (t.template_number?.startsWith('SBL-')) countFinal++;
      else other++;
    }
    
    return Response.json({
        total: templates.length,
        countTemp, countFinal, other
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});