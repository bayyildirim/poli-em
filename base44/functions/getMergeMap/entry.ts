import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const normalize = (value) => String(value || '')
  .trim()
  .toLocaleLowerCase('tr-TR')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/ı/g, 'i')
  .replace(/ğ/g, 'g')
  .replace(/ü/g, 'u')
  .replace(/ş/g, 's')
  .replace(/ö/g, 'o')
  .replace(/ç/g, 'c')
  .replace(/\s+/g, ' ')
  .replace(/[^a-z0-9\s]/g, '')
  .trim();

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
  if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  
  try {
    const allRecords = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 1000, skip);
      allRecords.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    const groupMap = new Map();
    for (const record of allRecords) {
      if (!record.company_id || !record.extracted_data?.description || !record.used_template_number) continue;

      const groupKey = `${record.company_id}|${normalize(record.extracted_data.description)}`;
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, {
          company_id: record.company_id,
          templates: new Set()
        });
      }
      groupMap.get(groupKey).templates.add(record.used_template_number);
    }

    const issueGroups = [...groupMap.values()].filter(group => group.templates.size > 1);

    const allTemplates = [];
    skip = 0;
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      allTemplates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    const mappings = [];
    const templatesToDelete = [];

    for (const group of issueGroups) {
      const templateNumbers = [...group.templates];
      const templateObjects = templateNumbers
        .map(tn => allTemplates.find(t => t.template_number === tn))
        .filter(Boolean)
        .sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

      if (templateObjects.length === 0) continue;

      const keep = templateObjects[0].template_number;
      const remove = templateNumbers.filter(tn => tn !== keep);

      if (remove.length > 0) {
        mappings.push({
          company_id: group.company_id,
          keep: keep,
          remove: remove
        });
        
        for (const rm of remove) {
          const templates = allTemplates.filter(t => t.template_number === rm);
          templatesToDelete.push(...templates.map(t => t.id));
        }
      }
    }

    return Response.json({
      success: true,
      mappings,
      templatesToDelete: [...new Set(templatesToDelete)]
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});