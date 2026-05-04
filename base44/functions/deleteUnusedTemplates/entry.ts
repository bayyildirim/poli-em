import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Tüm şablonları çek
    const allTemplates = [];
    let skip = 0;
    const limit = 1000;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', limit, skip);
      allTemplates.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    console.log(`[DELETE-UNUSED] Toplam ${allTemplates.length} şablon inceleniyor...`);

    // Tüm poliçeleri çek
    const allRecords = [];
    skip = 0;

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      allRecords.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    console.log(`[DELETE-UNUSED] ${allRecords.length} poliçe kontrol ediliyor...`);

    // Her şablonun ne kadar poliçe tarafından kullanıldığını hesapla
    const templateUsage = new Map();

    for (const template of allTemplates) {
      templateUsage.set(template.id, {
        template_number: template.template_number,
        company_name: template.company_name,
        description: template.extracted_data?.description,
        count: 0
      });
    }

    for (const record of allRecords) {
      const usedTemplateNumber = record.used_template_number;
      
      for (const [templateId, usage] of templateUsage.entries()) {
        if (usage.template_number === usedTemplateNumber) {
          usage.count++;
        }
      }
    }

    // Boşta kalan şablonları sil
    const deleted = [];

    for (const [templateId, usage] of templateUsage.entries()) {
      if (usage.count === 0) {
        console.log(`[DELETE] ${usage.template_number} silinecek (${usage.company_name}, kullanım: 0)`);
        
        await base44.asServiceRole.entities.PolicyTemplate.delete(templateId);
        
        deleted.push({
          template_number: usage.template_number,
          company_name: usage.company_name,
          description: usage.description
        });
      }
    }

    console.log(`[DELETE-UNUSED] ${deleted.length} boşta şablon silindi`);

    return Response.json({
      success: true,
      total_templates: allTemplates.length,
      templates_deleted: deleted.length,
      deleted: deleted
    });
  } catch (error) {
    console.error('[DELETE-UNUSED] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});