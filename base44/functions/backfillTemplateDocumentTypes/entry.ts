import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeText = (value = '') => String(value).trim().toLocaleLowerCase('tr-TR');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const deriveTypes = (template) => {
  const raw = String(template.extracted_data?.police_zeyil_adi || '').trim();
  const normalized = normalizeText(raw);

  if (!raw) {
    return {
      document_type: null,
      zeyil_type: null,
    };
  }

  if (normalized === 'poliçe' || normalized === 'police') {
    return {
      document_type: 'Poliçe',
      zeyil_type: null,
    };
  }

  return {
    document_type: 'Zeyil',
    zeyil_type: raw,
  };
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { limit = 10, skip = 0 } = await req.json().catch(() => ({}));
    const templates = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', limit, skip);
    let updated = 0;

    for (const template of templates) {
      const currentDocumentType = template.document_type || null;
      const currentZeyilType = template.zeyil_type || null;
      const derived = deriveTypes(template);

      if (currentDocumentType === derived.document_type && currentZeyilType === derived.zeyil_type) {
        continue;
      }

      await base44.asServiceRole.entities.PolicyTemplate.update(template.id, {
        document_type: derived.document_type,
        zeyil_type: derived.zeyil_type,
      });
      updated += 1;
      await sleep(400);
    }

    return Response.json({ success: true, updated, processed: templates.length, next_skip: skip + templates.length, has_more: templates.length === limit });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});