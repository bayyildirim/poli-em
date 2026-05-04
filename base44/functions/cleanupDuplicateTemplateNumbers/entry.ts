import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') return Response.json({ error: 'Admin yetkisi gerekli' }, { status: 403 });

    const templates = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      templates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    const byNumber = new Map();
    for (const template of templates) {
      if (!template.template_number) continue;
      const list = byNumber.get(template.template_number) || [];
      list.push(template);
      byNumber.set(template.template_number, list);
    }

    let deleted = 0;
    let duplicateGroups = 0;
    for (const [, group] of byNumber) {
      if (group.length < 2) continue;
      duplicateGroups += 1;
      const sorted = group.sort((a, b) => new Date(a.created_date || 0) - new Date(b.created_date || 0));
      for (const duplicate of sorted.slice(1)) {
        if (deleted >= 5) break;
        await base44.asServiceRole.entities.PolicyTemplate.delete(duplicate.id);
        deleted += 1;
      }
      if (deleted >= 5) break;
    }

    return Response.json({ success: true, duplicate_groups: duplicateGroups, deleted, has_more: deleted >= 5 });
  } catch (error) {
    console.error('[cleanupDuplicateTemplateNumbers]', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});