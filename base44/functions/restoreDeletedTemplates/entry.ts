import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const company_id = body.company_id;

    // Eğer company_id verilmişse sadece o şirketi, değilse tümünü çek (ama çok kayıt varsa bu yavaş olur)
    // Şirketler sayfasındaki buton için tüm şirketleri desteklemek gerek.
    const query = company_id ? { company_id } : {};
    
    // Tüm policy record'ları çek (SADECE template numarası olanları almak daha mantıklı ama filter'da isnull desteklenmiyor)
    const records = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.filter(query, '-created_date', 1000, skip);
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
    
    const existingTemplates = new Set(company_id ? allTpl.filter(t => t.company_id === company_id).map(t => t.template_number) : allTpl.map(t => t.template_number));
    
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

    const normalizeText = (value = '') => String(value).trim().toLowerCase()
      .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
      .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
      .replace(/[^a-z0-9]/g, '');

    // Eksik şablonları policy record'lardan çıkar ve yeniden oluştur veya mevcut olana bağla
    let restoredCount = 0;
    let mergedCount = 0;
    
    for (const missing of missingTemplates) {
      const sample = missing.sample_record;
      
      // İlk valid extracted_data'yı bul
      const sourceRecord = records.find(r => r.used_template_number === missing.template_number && r.extracted_data);
      if (!sourceRecord) continue;

      const descNorm = normalizeText(sourceRecord.extracted_data?.description);
      const existingForDesc = allTpl.find(t => 
        t.company_id === sample.company_id && 
        normalizeText(t.extracted_data?.description) === descNorm
      );

      if (existingForDesc) {
        // Mevcut bir şablon varsa, kayıp şablonu oluşturmak yerine kayıtları mevcut şablona yönlendir
        await base44.asServiceRole.functions.invoke('mergeTemplatesForIssue', {
          company_id: sample.company_id,
          description: sourceRecord.extracted_data?.description,
          templates: [existingForDesc.template_number, missing.template_number]
        }).catch(() => {});
        mergedCount++;
      } else {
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
        
        // allTpl listesine de ekleyelim ki sonraki eksik şablonlarda bunu da dikkate alsın
        allTpl.push({
          company_id: sample.company_id,
          template_number: missing.template_number,
          extracted_data: sourceRecord.extracted_data || {}
        });
        
        restoredCount++;
      }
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