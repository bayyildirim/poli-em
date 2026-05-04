import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { company_id, description } = await req.json();

    if (!company_id || !description) {
      return Response.json({ error: 'company_id ve description gerekli' }, { status: 400 });
    }

    // Normalize description
    const normalizeDesc = (desc) => {
      return String(desc)
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[^a-z0-9\s]/g, '');
    };

    const normalizedDesc = normalizeDesc(description);
    console.log(`[MERGE-ISSUE] Hedef: company=${company_id}, desc="${description}" (normalized: "${normalizedDesc}")`);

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

    console.log(`[MERGE-ISSUE] Toplam ${allRecords.length} record çekildi`);

    // Bu issue ile ilgili record'ları bul
    const affectedRecords = allRecords.filter(r => {
      if (!r.company_id || !r.extracted_data?.description) {
        return false;
      }
      const match = r.company_id === company_id && normalizeDesc(r.extracted_data.description) === normalizedDesc;
      if (match) {
        console.log(`[MERGE-ISSUE] Eşleşen record: ${r.file_name} (template: ${r.used_template_number})`);
      }
      return match;
    });

    console.log(`[MERGE-ISSUE] Toplam ${affectedRecords.length} etkilenen record bulundu`);

    if (affectedRecords.length === 0) {
      return Response.json({ error: 'Bu issue için kayıt bulunamadı', debugCompanyId: company_id, debugDesc: normalizedDesc }, { status: 404 });
    }

    // Kullanılan template'leri topla
    const templates = new Set();
    affectedRecords.forEach(r => {
      if (r.used_template_number) templates.add(r.used_template_number);
    });

    if (templates.size <= 1) {
      return Response.json({ 
        success: true,
        merged: 0,
        message: 'Birleştirilecek birden fazla şablon yok'
      });
    }

    // Tüm template'leri çek
    const allTemplates = [];
    let skip = 0;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', limit, skip);
      allTemplates.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    const templateMap = new Map(allTemplates.map(t => [t.template_number, t]));
    const templateObjects = Array.from(templates).map(tn => templateMap.get(tn)).filter(t => t);

    if (templateObjects.length <= 1) {
      return Response.json({ 
        success: true,
        merged: 0,
        message: 'Birleştirilecek şablon yok'
      });
    }

    // En eski template'i koru
    const sortedByDate = templateObjects.sort((a, b) => 
      new Date(a.created_date) - new Date(b.created_date)
    );

    const keepTemplate = sortedByDate[0];
    const removeTemplates = sortedByDate.slice(1);

    console.log(`[MERGE-ISSUE] ${company_id} | ${description}`);
    console.log(`[MERGE-ISSUE] Korunan: ${keepTemplate.template_number}`);
    console.log(`[MERGE-ISSUE] Silinecek: ${removeTemplates.map(t => t.template_number).join(', ')}`);

    // Kayıtları güncelle
    let updatedCount = 0;
    for (const removeTemplate of removeTemplates) {
      const recordsToUpdate = affectedRecords.filter(r => r.used_template_number === removeTemplate.template_number);
      
      for (const record of recordsToUpdate) {
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          used_template_number: keepTemplate.template_number
        });
        updatedCount++;
      }

      // Şablonu sil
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