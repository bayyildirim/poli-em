import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { limit = 20, skip = 0 } = await req.json().catch(() => ({}));
    const templates = await base44.asServiceRole.entities.PolicyTemplate.list('-updated_date', limit, skip);
    let updated = 0;
    let skipped = 0;

    for (const template of templates) {
      if (!template.file_url) {
        skipped += 1;
        continue;
      }

      const fileResponse = await fetch(template.file_url);
      if (!fileResponse.ok) {
        skipped += 1;
        continue;
      }

      const blob = await fileResponse.blob();
      const file = new File([blob], `template_copy_${template.id}.pdf`, { type: 'application/pdf' });
      const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file });

      if (!uploadRes?.file_url) {
        skipped += 1;
        continue;
      }

      await base44.asServiceRole.entities.PolicyTemplate.update(template.id, {
        file_url: uploadRes.file_url
      });
      updated += 1;
    }

    return Response.json({ success: true, updated, skipped, processed: templates.length, next_skip: skip + templates.length, has_more: templates.length === limit });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});