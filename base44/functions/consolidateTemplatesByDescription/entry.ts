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

    console.log(`[CONSOLIDATE-TEMPLATES] Toplam ${allTemplates.length} şablon inceleniyor...`);

    // Group by company_id + description
    const groupMap = new Map();

    for (const template of allTemplates) {
      if (!template.company_id || !template.extracted_data?.description) {
        continue;
      }

      const description = String(template.extracted_data.description).trim().toLowerCase();
      const groupKey = `${template.company_id}|${description}`;

      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, []);
      }
      groupMap.get(groupKey).push(template);
    }

    // Bunları birleştirme işlemi
    const merges = [];
    let totalMerged = 0;

    for (const [groupKey, templates] of groupMap.entries()) {
      if (templates.length <= 1) continue;

      // En eski (ilk oluşturulan) şablonu tutacak olarak seç
      const sortedByDate = templates.sort((a, b) => 
        new Date(a.created_date) - new Date(b.created_date)
      );

      const keepTemplate = sortedByDate[0];
      const removeTemplates = sortedByDate.slice(1);

      console.log(`\n[MERGE] Şablon ${keepTemplate.template_number} korunacak`);
      console.log(`        Silinecek: ${removeTemplates.map(t => t.template_number).join(', ')}`);

      // Bu removal şablonlarını kullanan tüm poliçeleri bul ve güncelle
      const allRecords = [];
      let recSkip = 0;
      let recBatch = [];

      do {
        recBatch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, recSkip);
        allRecords.push(...recBatch);
        recSkip += limit;
      } while (recBatch.length === limit);

      // Removal şablonlarını kullanan kayıtları güncelle
      let updatedCount = 0;
      for (const removeTemplate of removeTemplates) {
        const affectedRecords = allRecords.filter(r => r.used_template_number === removeTemplate.template_number);
        
        for (const record of affectedRecords) {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            used_template_number: keepTemplate.template_number
          });
          updatedCount++;
        }

        // Removal şablonunu sil
        await base44.asServiceRole.entities.PolicyTemplate.delete(removeTemplate.id);
      }

      merges.push({
        keep: {
          template_number: keepTemplate.template_number,
          company_name: keepTemplate.company_name,
          description: keepTemplate.extracted_data.description
        },
        removed: removeTemplates.map(t => ({
          template_number: t.template_number,
          company_name: t.company_name
        })),
        affected_records: updatedCount
      });

      totalMerged += removeTemplates.length;
    }

    console.log(`\n[CONSOLIDATE-TEMPLATES] ${totalMerged} şablon birleştirildi`);

    return Response.json({
      success: true,
      templates_consolidated: totalMerged,
      groups_merged: merges.length,
      merges: merges
    });
  } catch (error) {
    console.error('[CONSOLIDATE-TEMPLATES] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});