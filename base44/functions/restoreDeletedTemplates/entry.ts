import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { company_id } = await req.json();
    if (!company_id) return Response.json({ error: 'company_id gerekli' }, { status: 400 });

    // Şirkete ait tüm policy record'ları çek
    const records = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.filter({ company_id }, '-created_date', 1000, skip);
      records.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    // Kullanılan template'leri topla
    const usedTemplates = new Set(records.map(r => r.used_template_number).filter(Boolean));
    
    // Mevcut template'leri çek
    const allTpl = [];
    skip = 0;
    do {
      batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000, skip);
      allTpl.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);
    
    const existingTemplates = new Set(allTpl.filter(t => t.company_id === company_id).map(t => t.template_number));
    
    // Eksik şablonları tespit et
    const missingTemplates = [];
    for (const tmpl of usedTemplates) {
      if (tmpl && !existingTemplates.has(tmpl)) {
        // Bu şablonu kullanan record'ları bul
        const recordsUsingTemplate = records.filter(r => r.used_template_number === tmpl);
        if (recordsUsingTemplate.length > 0) {
          missingTemplates.push({
            template_number: tmpl,
            sample_record: recordsUsingTemplate[0],
            count: recordsUsingTemplate.length
          });
        }
      }
    }

    // Eksik şablonları policy record'lardan çıkar ve yeniden oluştur
    let restoredCount = 0;
    for (const missing of missingTemplates) {
      const sample = missing.sample_record;
      
      // İlk valid extracted_data'yı bul
      const sourceRecord = records.find(r => r.used_template_number === missing.template_number && r.extracted_data);
      if (!sourceRecord) continue;

      // Yeni şablon oluştur
      await base44.asServiceRole.entities.PolicyTemplate.create({
        company_id: sample.company_id,
        company_name: sample.company_name,
        policy_type_id: sample.policy_type_id || null,
        policy_type_name: sample.policy_type_name || null,
        template_number: missing.template_number,
        file_url: sourceRecord.file_url || sourceRecord.template_file_url || null,
        extracted_data: sourceRecord.extracted_data || {},
        document_type: sample.document_type || null,
        zeyil_type: sample.zeyil_type || null,
        ai_prompt: sourceRecord.ai_prompt || null,
        prim_sign: null
      });
      restoredCount++;
    }

    return Response.json({ 
      success: true, 
      restored_count: restoredCount,
      missing_templates: missingTemplates.map(m => ({ number: m.template_number, used_by: m.count }))
    });
  } catch (e) {
    console.error(e.message);
    return Response.json({ error: e.message }, { status: 500 });
  }
});