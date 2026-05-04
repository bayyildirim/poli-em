import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { description } = await req.json();
    if (!description) return Response.json({ error: 'description gerekli' }, { status: 400 });

    const normalize = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9\s]/g, '');
    const targetNorm = normalize(description);

    // Kayıtları çek
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 1000);
    const affected = records.filter(r => normalize(r.extracted_data?.description) === targetNorm);

    if (affected.length === 0) return Response.json({ success: true, merged: 0, message: 'Kayıt yok' });

    // Şablonları topla
    const templates = new Set(affected.map(r => r.used_template_number).filter(Boolean));
    if (templates.size <= 1) return Response.json({ success: true, merged: 0, message: 'Birleştir yok' });

    // Template'leri çek
    const allTpl = await base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 1000);
    const tplObjs = Array.from(templates).map(tn => allTpl.find(t => t.template_number === tn)).filter(Boolean)
      .sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

    if (tplObjs.length <= 1) return Response.json({ success: true, merged: 0, message: 'Birleştir yok' });

    const keep = tplObjs[0];
    const remove = tplObjs.slice(1);

    // Güncelle
    let cnt = 0;
    for (const t of remove) {
      const upd = affected.filter(r => r.used_template_number === t.template_number);
      for (const r of upd) {
        await base44.asServiceRole.entities.PolicyRecord.update(r.id, { used_template_number: keep.template_number });
        cnt++;
      }
      await base44.asServiceRole.entities.PolicyTemplate.delete(t.id);
    }

    return Response.json({ success: true, merged: remove.length, updated_records: cnt, keep_template: keep.template_number });
  } catch (e) {
    console.error(e.message);
    return Response.json({ error: e.message }, { status: 500 });
  }
});