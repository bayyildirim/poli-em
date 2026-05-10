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

  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const safeMaxUpdates = Math.max(1, Math.min(Number(body.max_updates) || 10, 500));

    const groupMap = new Map();
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 500, skip);
      for (const record of batch) {
        if (!record.company_id || !record.extracted_data?.description || !record.used_template_number) continue;

        const groupKey = `${record.company_id}|${normalize(record.extracted_data.description)}`;
        if (!groupMap.has(groupKey)) {
          groupMap.set(groupKey, {
            company_id: record.company_id,
            company_name: record.company_name,
            description: record.extracted_data.description,
            records: [],
            templates: new Set()
          });
        }

        const group = groupMap.get(groupKey);
        // Bellek şişmesini engellemek için tam kaydı değil sadece ID'yi tutuyoruz
        group.records.push({ id: record.id, used_template_number: record.used_template_number });
        group.templates.add(record.used_template_number);
      }
      skip += 500;
    } while (batch.length === 500);

    const issueGroups = [...groupMap.values()].filter(group => group.templates.size > 1);
    if (issueGroups.length === 0) {
      return Response.json({ success: true, merged: 0, updated_records: 0, remaining_records: 0, has_more: false, message: 'Birleştirilecek şablon yok' });
    }

    const group = issueGroups[0];

    const allTemplates = [];
    skip = 0;
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      allTemplates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    const templateNumbers = [...group.templates];
    const templateObjects = templateNumbers
      .map(templateNumber => allTemplates.find(template => template.template_number === templateNumber))
      .filter(Boolean)
      .sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

    const keepTemplate = templateObjects[0] || { template_number: templateNumbers[0] };
    const removeTemplateNumbers = templateNumbers.filter(templateNumber => templateNumber !== keepTemplate.template_number);
    const recordsToUpdate = group.records.filter(record => removeTemplateNumbers.includes(record.used_template_number));
    const currentBatch = recordsToUpdate.slice(0, safeMaxUpdates);

    let updatedCount = 0;
    for (const record of currentBatch) {
      let retries = 3;
      while (retries > 0) {
        try {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            used_template_number: keepTemplate.template_number
          });
          break;
        } catch (e) {
          retries--;
          if (retries === 0) throw e;
          await new Promise(r => setTimeout(r, 1000));
        }
      }
      updatedCount++;
      await new Promise(r => setTimeout(r, 100)); // To prevent rate limiting
    }

    const remainingRecords = recordsToUpdate.length - updatedCount;
    let deletedTemplates = 0;

    if (remainingRecords === 0) {
      const templatesToDelete = allTemplates.filter(template => removeTemplateNumbers.includes(template.template_number));
      for (const template of templatesToDelete) {
        try {
          await base44.asServiceRole.entities.PolicyTemplate.delete(template.id);
          deletedTemplates++;
        } catch (err) {
          console.warn('Şablon silinirken atlandı:', err.message);
        }
      }
    }

    return Response.json({
      success: true,
      merged: deletedTemplates,
      templates_consolidated: deletedTemplates,
      groups_merged: remainingRecords === 0 ? 1 : 0,
      updated_records: updatedCount,
      remaining_records: Math.max(remainingRecords, 0),
      has_more: remainingRecords > 0 || issueGroups.length > 1,
      keep_template: keepTemplate.template_number,
      current_group: {
        company_name: group.company_name,
        description: group.description
      }
    });
  } catch (error) {
    console.error('[CONSOLIDATE-TEMPLATES] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});