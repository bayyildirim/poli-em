import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    
    // 1. Şablonları al
    const templates = await base44.asServiceRole.entities.PolicyTemplate.list();
    const templateMap = {};
    templates.forEach(t => {
       if (t.template_number) {
           templateMap[t.template_number] = t.document_type || (t.template_number.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
       }
    });

    // 2. Kayıtları kontrol et
    const limit = 5000;
    let skip = 0;
    let batch = [];
    let mismatchedRecords = 0;
    let groupedByTemplate = {};

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      for (const r of batch) {
         if (r.used_template_number && r.document_type) {
            const tDocType = templateMap[r.used_template_number];
            if (tDocType && tDocType !== r.document_type) {
               mismatchedRecords++;
               if (!groupedByTemplate[r.used_template_number]) {
                   groupedByTemplate[r.used_template_number] = {
                       template_doc_type: tDocType,
                       record_doc_type: r.document_type,
                       count: 0
                   };
               }
               groupedByTemplate[r.used_template_number].count++;
            }
         }
      }
      skip += limit;
    } while (batch.length === limit);

    return Response.json({ 
        mismatchedRecords, 
        uniqueTemplatesAffected: Object.keys(groupedByTemplate).length,
        groupedByTemplate 
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});