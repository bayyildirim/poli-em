import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// Belirli bir şirketin poliçe türlerini LLM ile analiz edip benzer olanları birleştirir.
// dry_run=true ile sadece öneri döner, dry_run=false ile gerçekten birleştirir.

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try { body = await req.json(); } catch (_) {}
  const { company_id, dry_run = true } = body;

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required', user_role: user?.role }, { status: 403 });
    }

    // Tüm poliçe türlerini al
    const rawPolicyTypes = await base44.asServiceRole.entities.PolicyType.list();
    console.log('[DEBUG] rawPolicyTypes type:', typeof rawPolicyTypes, Array.isArray(rawPolicyTypes), JSON.stringify(rawPolicyTypes)?.slice(0, 200));
    const allPolicyTypes = Array.isArray(rawPolicyTypes) ? rawPolicyTypes : (rawPolicyTypes?.items || rawPolicyTypes?.data || []);
    const filtered = company_id
      ? allPolicyTypes.filter(pt => pt.company_id === company_id)
      : allPolicyTypes;

    if (filtered.length < 2) {
      return Response.json({ message: 'Birleştirilecek yeterli poliçe türü yok.', merges: [] });
    }

    // LLM ile benzer olanları grupla
    const names = filtered.map(pt => pt.name);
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

      // Canonical olan poliçe türünü bul (veya üyelerden ilkini kullan)
      let canonicalType = filtered.find(pt => pt.name === group.canonical)
        || filtered.find(pt => group.members.includes(pt.name));

      if (!canonicalType) continue;

      const otherMembers = group.members
        .filter(m => m !== canonicalType.name)
        .map(m => filtered.find(pt => pt.name === m))
        .filter(Boolean);

      if (otherMembers.length === 0) continue;

      merges.push({
        keep: { id: canonicalType.id, name: canonicalType.name },
        remove: otherMembers.map(pt => ({ id: pt.id, name: pt.name }))
      });

      if (!dry_run) {
        // Diğer poliçe türlerine ait kayıtları canonical türe yönlendir
        for (const oldType of otherMembers) {
          const records = await base44.asServiceRole.entities.PolicyRecord.filter({ policy_type_id: oldType.id });
          for (const record of records) {
            await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
              policy_type_id: canonicalType.id,
              policy_type_name: canonicalType.name
            });
          }
          // Eski poliçe türünü sil
          await base44.asServiceRole.entities.PolicyType.delete(oldType.id);
        }
      }
    }

    return Response.json({
      dry_run,
      total_groups: merges.length,
      merges,
      message: dry_run
        ? `${merges.length} birleştirme önerisi bulundu. Onaylamak için dry_run: false ile çalıştırın.`
        : `${merges.length} grup başarıyla birleştirildi.`
    });

  } catch (error) {
    console.error('mergeSimilarPolicyTypes error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});