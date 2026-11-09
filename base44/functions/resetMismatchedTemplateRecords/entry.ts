import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    
    // 1. Şablonları al ve tiplerini haritala
    const templates = await base44.asServiceRole.entities.PolicyTemplate.list();
    const templateMap = {};
    templates.forEach(t => {
       if (t.template_number) {
           templateMap[t.template_number] = t.document_type || (t.template_number.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
       }
    });

    const limit = 200;
    let skip = 0;
    let batch = [];
    let resetCount = 0;

    // 2. Kayıtları tara ve yanlış eşleşenleri yavaşça düzelt
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);

      const toUpdate = batch.filter(r => {
         if (!r.used_template_number || !r.document_type) return false;
         const tDocType = templateMap[r.used_template_number];
         return tDocType && tDocType !== r.document_type;
      });

      // Teker teker ve logsul işle (rate limit'i aşmamak ve hızlı bitirmek için)
      for (const r of toUpdate) {
          await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
              extraction_status: 'pending_template',
              used_template_number: null
          });
          resetCount++;
          await new Promise(res => setTimeout(res, 30));
      }
      
      skip += limit;
      // Rate limit'e takılmamak için sayfa geçişlerinde bekle
      await new Promise(res => setTimeout(res, 300));
    } while (batch.length === limit);

    return Response.json({ success: true, resetCount });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});