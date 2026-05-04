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
          company_name: record.company_name,
          description: record.extracted_data.description,
          records: [],
          templates: new Set()
        });
      }

      const group = groupMap.get(groupKey);
      group.records.push(record);
      group.templates.add(record.used_template_number);
    }

    const issueGroups = [...groupMap.values()].filter(group => group.templates.size > 1);

    const allTemplates = [];
    skip = 0;
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      allTemplates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    let updatedCount = 0;
    let deletedCount = 0;

    for (const group of issueGroups) {
      const templateNumbers = [...group.templates];
      const templateObjects = templateNumbers
        .map(templateNumber => allTemplates.find(template => template.template_number === templateNumber))
        .filter(Boolean)
        .sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

      const keepTemplate = templateObjects[0] || { template_number: templateNumbers[0] };
      const removeTemplateNumbers = templateNumbers.filter(templateNumber => templateNumber !== keepTemplate.template_number);
      const recordsToUpdate = group.records.filter(record => removeTemplateNumbers.includes(record.used_template_number));
      
      for (const record of recordsToUpdate) {
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          used_template_number: keepTemplate.template_number
        });
        updatedCount++;
      }

      const templatesToDelete = allTemplates.filter(template => removeTemplateNumbers.includes(template.template_number));
      for (const template of templatesToDelete) {
        await base44.asServiceRole.entities.PolicyTemplate.delete(template.id);
        deletedCount++;
      }
    }

    return Response.json({
      success: true,
      updatedCount,
      deletedCount
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});