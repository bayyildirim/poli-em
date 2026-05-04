import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { description } = await req.json();
    if (!description) {
      return Response.json({ error: 'description gerekli' }, { status: 400 });
    }

    const normalizeDesc = (desc) => {
      return String(desc).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9\s]/g, '');
    };

    const normalizedDesc = normalizeDesc(description);

    // Tüm record'ları çek
    const allRecords = [];
    let skip = 0;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 1000, skip);
      allRecords.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    // Bu description ile eşleşen record'ları bul
    const affectedRecords = allRecords.filter(r => 
      r.extracted_data?.description && 
      normalizeDesc(r.extracted_data.description) === normalizedDesc
    );

    if (affectedRecords.length === 0) {
      return Response.json({ success: true, merged: 0, message: 'Kayıt bulunamadı' });
    }

    // Şablonları topla
    const templates = new Set();
    affectedRecords.forEach(r => {
      if (r.used_template_number) templates.add(r.used_template_number);
    });

    if (templates.size <= 1) {
      return Response.json({ success: true, merged: 0, message: 'Birleştirilecek şablon yok' });
    }

    // Template'leri çek
    const allTemplates = [];
    skip = 0;
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      allTemplates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    const templateMap = new Map(allTemplates.map(t => [t.template_number, t]));
    const templateObjects = Array.from(templates)
      .map(tn => templateMap.get(tn))
      .filter(t => t)
      .sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

    if (templateObjects.length <= 1) {
      return Response.json({ success: true, merged: 0, message: 'Birleştirilecek şablon yok' });
    }

    const keepTemplate = templateObjects[0];
    const removeTemplates = templateObjects.slice(1);

    // Kayıtları güncelle ve şablonları sil
    let updatedCount = 0;
    for (const removeTemplate of removeTemplates) {
      const toUpdate = affectedRecords.filter(r => r.used_template_number === removeTemplate.template_number);
      for (const record of toUpdate) {
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          used_template_number: keepTemplate.template_number
        });
        updatedCount++;
      }
      await base44.asServiceRole.entities.PolicyTemplate.delete(removeTemplate.id);
    }

    return Response.json({
      success: true,
      merged: removeTemplates.length,
      updated_records: updatedCount,
      keep_template: keepTemplate.template_number
    });
  } catch (error) {
    console.error('[MERGE-ISSUE] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});