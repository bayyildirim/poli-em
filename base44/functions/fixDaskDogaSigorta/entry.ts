import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    // 1. Doga Sigorta records using SBL-015 -> SBL-009
    const dogaSBL015 = await base44.asServiceRole.entities.PolicyRecord.filter({
      company_id: '69c33882a2499c368042d6bb',
      used_template_number: 'SBL-015'
    }, null, 1000);

    for (const record of dogaSBL015) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, { used_template_number: 'SBL-009' });
    }

    // 2. Doga Sigorta records using SBL-296 -> SBL-009
    const dogaSBL296 = await base44.asServiceRole.entities.PolicyRecord.filter({
      company_id: '69c33882a2499c368042d6bb',
      used_template_number: 'SBL-296'
    }, null, 1000);

    for (const record of dogaSBL296) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, { used_template_number: 'SBL-009' });
    }

    // 3. Delete all SBL-296 templates
    const templates296 = await base44.asServiceRole.entities.PolicyTemplate.filter({
      template_number: 'SBL-296'
    });
    for (const template of templates296) {
      await base44.asServiceRole.entities.PolicyTemplate.delete(template.id);
    }

    // 4. Cleanup SBL-009 duplicates (keep the first one)
    const templates009 = await base44.asServiceRole.entities.PolicyTemplate.filter({
      template_number: 'SBL-009'
    });
    if (templates009.length > 1) {
      const sorted = templates009.sort((a, b) => new Date(a.created_date) - new Date(b.created_date));
      for (let i = 1; i < sorted.length; i++) {
        await base44.asServiceRole.entities.PolicyTemplate.delete(sorted[i].id);
      }
    }

    return Response.json({
      success: true,
      updated_sbl015: dogaSBL015.length,
      updated_sbl296: dogaSBL296.length,
      deleted_sbl296_templates: templates296.length,
      deleted_sbl009_duplicates: templates009.length > 1 ? templates009.length - 1 : 0
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});