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

    const { company_id, description, templates, max_updates = 10 } = await req.json();
    if (!company_id || !description) {
      return Response.json({ error: 'company_id ve description gerekli' }, { status: 400 });
    }

    const targetNorm = normalize(description);
    const safeMaxUpdates = Math.max(1, Math.min(Number(max_updates) || 10, 25));

    let templateNumbers = templates || [];
    
    if (templateNumbers.length === 0) {
      const records = [];
      let skip = 0;
      let batch = [];
      do {
        batch = await base44.asServiceRole.entities.PolicyRecord.filter({ company_id }, '-created_date', 1000, skip);
        records.push(...batch);
        skip += 1000;
      } while (batch.length === 1000);

      const affected = records.filter(record => normalize(record.extracted_data?.description) === targetNorm);
      templateNumbers = [...new Set(affected.map(record => record.used_template_number).filter(Boolean))];
    }

    if (templateNumbers.length <= 1) {
      return Response.json({ success: true, merged: 0, updated_records: 0, remaining_records: 0, has_more: false, message: 'Birleştirilecek şablon yok' });
    }

    const allTemplates = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      allTemplates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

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
    for (const tn of removeTemplateNumbers) {
      let tempSkip = 0;
      let tempBatch = [];
      do {
        tempBatch = await base44.asServiceRole.entities.PolicyRecord.filter({ company_id, used_template_number: tn }, null, 500, tempSkip);
        recordsToUpdate.push(...tempBatch);
        tempSkip += 500;
        if (tempBatch.length === 500) await new Promise(r => setTimeout(r, 200));
      } while (tempBatch.length === 500);
    }
    
    // Çift kontrol: gerçekten açıklamaları uyuşuyor mu?
    const verifiedRecords = recordsToUpdate.filter(record => normalize(record.extracted_data?.description) === targetNorm);

    const currentBatch = verifiedRecords.slice(0, safeMaxUpdates);

    let updatedCount = 0;
    for (const record of currentBatch) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        used_template_number: keepTemplate.template_number
      });
      updatedCount++;
      await new Promise(r => setTimeout(r, 100)); // Rate limit'i engellemek için küçük bir gecikme
    }

    const remainingRecords = verifiedRecords.length - updatedCount;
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
      updated_records: updatedCount,
      remaining_records: Math.max(remainingRecords, 0),
      has_more: remainingRecords > 0,
      keep_template: keepTemplate.template_number
    });
  } catch (error) {
    console.error('[MERGE-ISSUE] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});