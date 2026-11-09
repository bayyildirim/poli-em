import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Tüm template'leri çek
    let tmpls = [];
    let skip = 0;
    do {
      const batch = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 500, skip);
      tmpls.push(...batch);
      skip += 500;
    } while (tmpls.length < 10000 && skip < 50000);

    // company_id boş olanları bul
    const broken = tmpls.filter(t => !t.company_id);
    
    if (broken.length === 0) {
      return Response.json({ success: true, fixed: 0, message: 'Hiç sorunlu şablon yok' });
    }

    // Tüm policy record'ları çek
    let records = [];
    skip = 0;
    do {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 1000, skip);
      records.push(...batch);
      skip += 1000;
    } while (records.length < 20000 && skip < 100000);

    // Her broken template için matching record bul ve düzelt
    let fixedCount = 0;
    for (const brokenTpl of broken) {
      // Bu şablonukullananbir record bul
      const usingRecord = records.find(r => r.used_template_number === brokenTpl.template_number);
      if (!usingRecord) continue;

      // Şablonu güncelle
      await base44.asServiceRole.entities.PolicyTemplate.update(brokenTpl.id, {
        company_id: usingRecord.company_id || brokenTpl.company_id,
        company_name: usingRecord.company_name || brokenTpl.company_name
      });
      fixedCount++;
    }

    return Response.json({ 
      success: true, 
      fixed: fixedCount,
      broken_total: broken.length,
      message: `${fixedCount}/${broken.length} şablon düzeltildi`
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});