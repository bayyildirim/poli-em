import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Tüm record'ları çek
    const allRecords = [];
    let recSkip = 0;
    const limit = 1000;
    let recBatch = [];

    do {
      recBatch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, recSkip);
      allRecords.push(...recBatch);
      recSkip += limit;
    } while (recBatch.length === limit);

    console.log(`[CONSOLIDATE-TEMPLATES] Toplam ${allRecords.length} record inceleniyor...`);

    // Record'ları company_id + normalized description'a göre grupla
    const normalizeDesc = (desc) => {
      return String(desc)
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[^a-z0-9\s]/g, '');
    };

    const groupMap = new Map();

    for (const record of allRecords) {
      if (!record.company_id || !record.extracted_data?.description) {
        continue;
      }

      const description = normalizeDesc(record.extracted_data.description);
      const groupKey = `${record.company_id}|${description}`;

      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, { records: [], templates: new Set() });
      }

      groupMap.get(groupKey).records.push(record);
      if (record.used_template_number) {
        groupMap.get(groupKey).templates.add(record.used_template_number);
      }
    }

    // Tüm şablonları çek (silinecekleri belirlemek için)
    const allTemplates = [];
    let skip = 0;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', limit, skip);
      allTemplates.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    const templateMap = new Map(allTemplates.map(t => [t.template_number, t]));

    // Bunları birleştirme işlemi
    const merges = [];
    let totalMerged = 0;

    for (const [groupKey, { records, templates }] of groupMap.entries()) {
      const templateList = Array.from(templates);
      if (templateList.length <= 1) continue;

      // En eski template'i koru
      const templateObjects = templateList.map(tn => templateMap.get(tn)).filter(t => t);
      if (templateObjects.length <= 1) continue;

      const sortedByDate = templateObjects.sort((a, b) => 
        new Date(a.created_date) - new Date(b.created_date)
      );

      const keepTemplate = sortedByDate[0];
      const removeTemplates = sortedByDate.slice(1);

      console.log(`\n[MERGE] Şablon ${keepTemplate.template_number} korunacak`);
      console.log(`        Silinecek: ${removeTemplates.map(t => t.template_number).join(', ')}`);

      // Bu removal şablonlarını kullanan record'ları güncelle
      let updatedCount = 0;
      for (const removeTemplate of removeTemplates) {
        const affectedRecords = records.filter(r => r.used_template_number === removeTemplate.template_number);
        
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