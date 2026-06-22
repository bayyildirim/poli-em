import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Sağlık poliçelerinde "Yatışsız Tedavi" (ayakta tedavi) yıllık hak sayısını PDF'den
// çıkarıp extracted_data.ayakta_hak_sayisi alanına yazar.
// Kural: hak sayısı > 0 ise ayakta tedavi teminatı var demektir.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body = {};
    try { body = await req.json(); } catch (_) {}
    const limit = body.limit || 25;
    const force = body.force === true;

    // Tüm sağlık poliçelerini topla (policy_type_name "SAĞLIK" içerenler)
    const all = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000);
    const healthRecords = all.filter(r =>
      /sa[ğg]l[ıi]k/i.test(r.policy_type_name || '') &&
      r.file_url &&
      r.extraction_status === 'completed'
    );

    // İşlenecekler: force değilse alanı henüz olmayanlar
    const pending = healthRecords.filter(r => {
      const v = r.extracted_data?.ayakta_hak_sayisi;
      return force || v === undefined || v === null || v === '';
    });

    const batch = pending.slice(0, limit);
    let processed = 0;
    let withAyakta = 0;
    const errors = [];

    for (const record of batch) {
      try {
        const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
          prompt: `Bu sağlık sigortası poliçesi PDF'indeki TEMİNATLAR tablosuna bak. "Yatışsız Tedavi" (ayakta tedavi) bölümünü bul. Bu bölümdeki kalemlerin (Doktor Muayene, Tanı, Fizik Tedavi vb.) YILLIK ADET sütunundaki hak sayısını çıkar. Yatışsız Tedavi başlığının yanındaki toplam adet varsa onu, yoksa kalemlerdeki en yüksek yıllık adedi ver. Yatışsız Tedavi bölümü yoksa veya hiç adet yoksa 0 ver.`,
          file_urls: [record.file_url],
          model: 'gemini_3_flash',
          response_json_schema: {
            type: 'object',
            properties: {
              ayakta_hak_sayisi: { type: 'number', description: 'Yatışsız (ayakta) tedavi yıllık hak sayısı, yoksa 0' }
            }
          }
        });

        const count = Number(result?.ayakta_hak_sayisi) || 0;
        if (count > 0) withAyakta += 1;

        const updatedData = { ...(record.extracted_data || {}), ayakta_hak_sayisi: count };
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, { extracted_data: updatedData });
        processed += 1;
      } catch (e) {
        errors.push({ id: record.id, error: e.message });
      }
    }

    return Response.json({
      success: true,
      total_health: healthRecords.length,
      remaining_after_batch: pending.length - processed,
      processed,
      with_ayakta_teminat: withAyakta,
      errors
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});