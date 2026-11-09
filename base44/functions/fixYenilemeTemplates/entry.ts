import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    let updatedTemplates = 0;
    let updatedRecords = 0;

    // 1. Fix PolicyTemplates
    const templates = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.filter({ document_type: 'Zeyil' }, null, 1000, skip);
      templates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    for (const t of templates) {
      const zeyilType = String(t.zeyil_type || '').toLocaleLowerCase('tr-TR');
      const extractedZeyil = String(t.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      
      if (zeyilType.includes('yenileme') || extractedZeyil.includes('yenileme') || 
          zeyilType === 'poliçe' || extractedZeyil === 'poliçe' ||
          zeyilType === 'police' || extractedZeyil === 'police') {
          
        const newData = { ...(t.extracted_data || {}) };
        newData.police_zeyil_adi = 'Poliçe';
        
        await base44.asServiceRole.entities.PolicyTemplate.update(t.id, {
          document_type: 'Poliçe',
          zeyil_type: null,
          extracted_data: newData,
          prim_sign: 'plus'
        });
        updatedTemplates++;
      }
    }

    // 2. Fix PolicyRecords
    const records = [];
    skip = 0;
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.filter({ document_type: 'Zeyil' }, null, 1000, skip);
      records.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    for (const r of records) {
      const zeyilType = String(r.zeyil_type || '').toLocaleLowerCase('tr-TR');
      const extractedZeyil = String(r.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      
      if (zeyilType.includes('yenileme') || extractedZeyil.includes('yenileme') || 
          zeyilType === 'poliçe' || extractedZeyil === 'poliçe' ||
          zeyilType === 'police' || extractedZeyil === 'police') {
          
        const newData = { ...(r.extracted_data || {}) };
        newData.police_zeyil_adi = 'Poliçe';
        
        await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          document_type: 'Poliçe',
          zeyil_type: null,
          extracted_data: newData
        });
        updatedRecords++;
      }
    }

    return Response.json({ 
      success: true, 
      updated_templates: updatedTemplates, 
      updated_records: updatedRecords,
      message: `${updatedTemplates} Şablon ve ${updatedRecords} Poliçe Kaydı 'Ana Poliçe' olarak düzeltildi.` 
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});