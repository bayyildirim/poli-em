import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const templates = [];
    let skipT = 0;
    while (true) {
      const batch = await base44.asServiceRole.entities.PolicyTemplate.list(null, 1000, skipT);
      if (batch.length === 0) break;
      templates.push(...batch);
      skipT += 1000;
    }

    let updated = 0;

    for (const t of templates) {
      if (t.template_number?.startsWith('TEMP-')) {
        const newNum = t.template_number.replace('TEMP-', '');
        try {
          await base44.asServiceRole.entities.PolicyTemplate.update(t.id, { template_number: newNum });
          updated++;
          await wait(500); // Bekle ki rate limit patlamasın
        } catch (e) {
          if (e?.response?.status === 429) {
            await wait(5000);
            await base44.asServiceRole.entities.PolicyTemplate.update(t.id, { template_number: newNum });
            updated++;
          }
        }
      }
    }

    return Response.json({ success: true, updated });

  } catch (error) {
    console.error(error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});