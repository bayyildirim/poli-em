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
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const safeMaxUpdates = Math.max(1, Math.min(Number(body.max_updates) || 10, 50));

    let skip = 0;
    const limit = 500;
    let batch = [];
    const groupMap = new Map();
    let targetGroup = null;

    // Sadece bir sorunlu grubu bulana kadar tara
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      for (const record of batch) {
        if (!record.company_id || !record.extracted_data?.description || !record.used_template_number) continue;

        const groupKey = `${record.company_id}|${normalize(record.extracted_data.description)}`;
        if (!groupMap.has(groupKey)) {
          groupMap.set(groupKey, {
            company_id: record.company_id,
            company_name: record.company_name,
            description: record.extracted_data.description,
            templates: new Set()
          });
        }

        const group = groupMap.get(groupKey);
        group.templates.add(record.used_template_number);
        
        if (group.templates.size > 1) {
          targetGroup = group;
          break; // Sorunlu grubu bulduk, döngüden çık
        }
      }
      
      if (targetGroup) break;
      skip += limit;
      await new Promise(r => setTimeout(r, 10)); // GC
    } while (batch.length === limit);

    if (!targetGroup) {
      return Response.json({ success: true, merged: 0, updated_records: 0, remaining_records: 0, has_more: false, message: 'Birleştirilecek şablon yok' });
    }

    // Sorunlu grup için tüm kayıtları bul ve birleştir (mergeTemplatesForIssue.js'teki mantıkla)
    const targetNorm = normalize(targetGroup.description);
    const company_id = targetGroup.company_id;

    // Bulmak için şirketin kayıtlarını tara
    let cSkip = 0;
    let cBatch = [];
    const foundTemplates = new Set();
    do {
      cBatch = await base44.asServiceRole.entities.PolicyRecord.filter({ company_id }, '-created_date', 500, cSkip);
      for (const record of cBatch) {
        if (normalize(record.extracted_data?.description) === targetNorm && record.used_template_number) {
          foundTemplates.add(record.used_template_number);
        }
      }
      cSkip += 500;
      await new Promise(r => setTimeout(r, 10));
    } while (cBatch.length === 500);

    const templateNumbers = [...foundTemplates];

    const allTemplates = [];
    let tSkip = 0;
    let tBatch = [];
    do {
      // In consolidateTemplatesByDescription we process all companies, but we can't filter by company_id here since it processes the whole system
      // Still, fetching all templates is usually fast since there are < 10k templates.
      tBatch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, tSkip);
      allTemplates.push(...tBatch);
      tSkip += 1000;
    } while (tBatch.length === 1000);

    const companyRecords = await base44.asServiceRole.entities.Company.filter({ id: company_id }, null, 1);
    let companyCode = null;
    if (companyRecords[0]?.code) {
      let str = String(companyRecords[0].code).toLocaleUpperCase('tr-TR');
      str = str.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
      companyCode = str.replace(/[^A-Z0-9]/g, '');
    }

    const templateObjects = templateNumbers
      .map(templateNumber => allTemplates.find(template => template.template_number === templateNumber))
      .filter(Boolean)
      .sort((a, b) => {
        if (companyCode) {
          const aMatch = a.template_number.startsWith(companyCode);
          const bMatch = b.template_number.startsWith(companyCode);
          if (aMatch && !bMatch) return -1;
          if (!aMatch && bMatch) return 1;
        }
        return new Date(a.created_date) - new Date(b.created_date);
      });

    const keepTemplate = templateObjects[0] || { template_number: templateNumbers[0] };
    const removeTemplateNumbers = templateNumbers.filter(templateNumber => templateNumber !== keepTemplate.template_number);
    
    const recordsToUpdate = [];
    let hasMoreInGroup = false;

    for (const tn of removeTemplateNumbers) {
      let tempSkip = 0;
      let tempBatch = [];
      do {
        tempBatch = await base44.asServiceRole.entities.PolicyRecord.filter({ company_id, used_template_number: tn }, null, 500, tempSkip);
        for (const record of tempBatch) {
          if (normalize(record.extracted_data?.description) === targetNorm) {
            if (recordsToUpdate.length < safeMaxUpdates) {
              recordsToUpdate.push(record);
            } else {
              hasMoreInGroup = true;
              break;
            }
          }
        }
        
        if (hasMoreInGroup) break;
        
        tempSkip += 500;
      } while (tempBatch.length === 500);
      
      if (hasMoreInGroup) break;
    }

    let updatedCount = 0;
    for (const record of recordsToUpdate) {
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
      await new Promise(r => setTimeout(r, 50));
    }

    let deletedTemplates = 0;

    if (!hasMoreInGroup && updatedCount > 0) {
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

    const hasOtherGroups = Array.from(groupMap.values()).filter(g => g.templates.size > 1).length > 1;

    return Response.json({
      success: true,
      merged: deletedTemplates,
      templates_consolidated: deletedTemplates,
      groups_merged: !hasMoreInGroup ? 1 : 0,
      updated_records: updatedCount,
      remaining_records: hasMoreInGroup ? -1 : 0,
      has_more: hasMoreInGroup || hasOtherGroups,
      keep_template: keepTemplate.template_number,
      current_group: {
        company_name: targetGroup.company_name,
        description: targetGroup.description
      }
    });

  } catch (error) {
    console.error('[CONSOLIDATE-TEMPLATES] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});