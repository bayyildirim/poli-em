import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    // Opsiyonel: admin kontrolü eklenebilir
    
    let body = {};
    try {
        body = await req.json();
    } catch(e) {}
    
    const { old_number, new_number, template_id } = body;

    if (!new_number || (!old_number && !template_id)) {
      return Response.json({ error: 'Eksik parametre' }, { status: 400 });
    }

    // Check if new number already exists
    const existing = await base44.asServiceRole.entities.PolicyTemplate.filter({ template_number: new_number });
    if (existing && existing.length > 0) {
      return Response.json({ error: 'Bu şablon numarası zaten kullanımda' }, { status: 400 });
    }

    // Find the template
    let template;
    if (template_id) {
        const t = await base44.asServiceRole.entities.PolicyTemplate.filter({ id: template_id }, null, 1);
        template = t[0];
    } else {
        const t = await base44.asServiceRole.entities.PolicyTemplate.filter({ template_number: old_number }, null, 1);
        template = t[0];
    }
    
    if (!template) {
      return Response.json({ error: 'Şablon bulunamadı' }, { status: 404 });
    }
    
    const actualOldNumber = template.template_number;

    // Update template
    await base44.asServiceRole.entities.PolicyTemplate.update(template.id, { template_number: new_number });

    // Update all records using this template
    let updatedRecords = 0;
    if (actualOldNumber) {
        let skip = 0;
        while (true) {
          const batch = await base44.asServiceRole.entities.PolicyRecord.filter({ used_template_number: actualOldNumber }, null, 1000, skip);
          if (batch.length === 0) break;
          
          const promises = [];
          for (const record of batch) {
            promises.push(base44.asServiceRole.entities.PolicyRecord.update(record.id, { used_template_number: new_number }));
            updatedRecords++;
          }
          await Promise.all(promises);
          skip += 1000;
        }
    }

    return Response.json({ success: true, updated_records: updatedRecords, new_number });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});