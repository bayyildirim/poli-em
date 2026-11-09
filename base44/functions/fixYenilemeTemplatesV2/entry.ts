import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    let updatedTemplates = 0;

    const templates = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      templates.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    for (const t of templates) {
      const docType = String(t.document_type || '').toLocaleLowerCase('tr-TR');
      const zeyilType = String(t.zeyil_type || '').toLocaleLowerCase('tr-TR');
      const extractedZeyil = String(t.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      const desc = String(t.extracted_data?.description || '').toLocaleLowerCase('tr-TR');
      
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

    return Response.json({ 
      success: true, 
      updated_templates: updatedTemplates, 
      message: `${updatedTemplates} Şablon 'Ana Poliçe' olarak düzeltildi.` 
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});