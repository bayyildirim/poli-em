import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const records = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.filter({ document_type: 'Zeyil' }, null, 1000, skip);
      records.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    let updatedCount = 0;

    for (const r of records) {
      const isZeyilTypePolice = r.zeyil_type && r.zeyil_type.toLocaleLowerCase('tr-TR') === 'poliçe';
      const isExtractedPolice = r.extracted_data?.police_zeyil_adi && r.extracted_data.police_zeyil_adi.toLocaleLowerCase('tr-TR') === 'poliçe';
      const isExtractedYenileme = r.extracted_data?.police_zeyil_adi && r.extracted_data.police_zeyil_adi.toLocaleLowerCase('tr-TR') === 'yenileme';
      const isZeyilTypeYenileme = r.zeyil_type && r.zeyil_type.toLocaleLowerCase('tr-TR') === 'yenileme';

      if (isZeyilTypePolice || isExtractedPolice || isExtractedYenileme || isZeyilTypeYenileme) {
        const newData = { ...(r.extracted_data || {}) };
        newData.police_zeyil_adi = 'Poliçe'; // Force as Poliçe (Ana poliçe)
        
        await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          document_type: 'Poliçe',
          zeyil_type: null,
          extracted_data: newData
        });
        updatedCount++;
      }
    }

    return Response.json({ success: true, updated_count: updatedCount, message: `${updatedCount} adet hatalı Zeyil kaydı Ana Poliçe olarak düzeltildi.` });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});