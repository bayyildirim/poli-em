import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const templates = await base44.asServiceRole.entities.PolicyTemplate.list(null, 1000);
    let tempCount = 0;
    let newCount = 0;
    
    templates.forEach(t => {
      if (t.template_number && t.template_number.startsWith('TEMP-')) {
        tempCount++;
      } else if (t.template_number && t.template_number.includes('-ZEYIL')) {
        newCount++; // Yeni formatta zeyil olduğunu gösterir
      }
    });

    return Response.json({ 
        total_templates: templates.length,
        temp_prefixed_count: tempCount,
        zeyil_formatted_count: newCount
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});