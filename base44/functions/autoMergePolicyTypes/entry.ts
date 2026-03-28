import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// Scheduled automation tarafından çağrılır.
// Tüm şirketler için benzer poliçe türlerini otomatik birleştirir.

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    // Tüm poliçe türlerini al
    const rawPolicyTypes = await base44.asServiceRole.entities.PolicyType.list();
    const allPolicyTypes = Array.isArray(rawPolicyTypes) ? rawPolicyTypes : (rawPolicyTypes?.items || rawPolicyTypes?.data || []);

    if (allPolicyTypes.length < 2) {
      console.log('[autoMergePolicyTypes] Birleştirilecek yeterli poliçe türü yok.');
      return Response.json({ message: 'Birleştirilecek yeterli poliçe türü yok.', merges: [] });
    }

    const names = allPolicyTypes.map(pt => pt.name);
    const llmPrompt = `Aşağıdaki sigorta poliçesi türü adlarını incele. 
Sadece yazım farklılığı, ek kelimeler (örn: "Katılım", "Sigortası", "Poliçesi") veya kısaltma farkı olan türleri AYNI grup içine koy.
Gerçekten farklı ürünler AYRI gruplarda olmalı.

Poliçe Türleri:
${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}

Her grup için en kısa/temiz olan adı "canonical" (ana ad) olarak seç.
Sadece 2 veya daha fazla üyesi olan grupları döndür.

JSON formatında: { "groups": [ { "canonical": "Ana Ad", "members": ["Ad1", "Ad2", ...] } ] }`;

    const llmResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: llmPrompt,
      model: 'gpt_5_mini',
      response_json_schema: {
        type: 'object',
        properties: {
          groups: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                canonical: { type: 'string' },
                members: { type: 'array', items: { type: 'string' } }
              }
            }
          }
        }
      }
    });

    const groups = llmResult?.groups || [];
    const merges = [];

    for (const group of groups) {
      if (!group.canonical || !group.members || group.members.length < 2) continue;

      let canonicalType = allPolicyTypes.find(pt => pt.name === group.canonical)
        || allPolicyTypes.find(pt => group.members.includes(pt.name));

      if (!canonicalType) continue;

      const otherMembers = group.members
        .filter(m => m !== canonicalType.name)
        .map(m => allPolicyTypes.find(pt => pt.name === m))
        .filter(Boolean);

      if (otherMembers.length === 0) continue;

      merges.push({
        keep: { id: canonicalType.id, name: canonicalType.name },
        remove: otherMembers.map(pt => ({ id: pt.id, name: pt.name }))
      });

      // Kayıtları aktarıp eski türleri sil
      for (const oldType of otherMembers) {
        const records = await base44.asServiceRole.entities.PolicyRecord.filter({ policy_type_id: oldType.id });
        for (const record of records) {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            policy_type_id: canonicalType.id,
            policy_type_name: canonicalType.name
          });
        }
        await base44.asServiceRole.entities.PolicyType.delete(oldType.id);
      }
    }

    console.log(`[autoMergePolicyTypes] ${merges.length} grup birleştirildi.`);
    return Response.json({
      total_groups: merges.length,
      merges,
      message: `${merges.length} grup başarıyla birleştirildi.`
    });

  } catch (error) {
    console.error('[autoMergePolicyTypes] error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});