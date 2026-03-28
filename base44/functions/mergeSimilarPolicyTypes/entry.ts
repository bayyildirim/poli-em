import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// Belirli bir şirketin (veya tüm şirketlerin) poliçe türlerini LLM ile analiz edip benzer olanları birleştirir.
// dry_run=true ile sadece öneri döner, dry_run=false ile gerçekten birleştirir.

const parseEntityList = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try { const p = JSON.parse(raw); return Array.isArray(p) ? p : (p?.items || p?.data || []); } catch (_) { return []; }
  }
  return raw?.items || raw?.data || [];
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try { body = await req.json(); } catch (_) {}
  const { company_id, dry_run = true } = body;

  try {
    const user = await base44.auth.me();
    console.log('[mergeSimilarPolicyTypes] user:', user?.email, 'role:', user?.role);

    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required', user_role: user?.role }, { status: 403 });
    }

    // Tüm poliçe türlerini al — extractPdfData'nın başarıyla kullandığı pattern
    const rawPolicyTypes = await base44.asServiceRole.entities.PolicyType.list();
    console.log('[mergeSimilarPolicyTypes] rawPolicyTypes type:', typeof rawPolicyTypes, 'isArray:', Array.isArray(rawPolicyTypes));
    const allPolicyTypes = parseEntityList(rawPolicyTypes);
    const filtered = company_id ? allPolicyTypes.filter(pt => pt.company_id === company_id) : allPolicyTypes;

    console.log('[mergeSimilarPolicyTypes] total:', allPolicyTypes.length, 'filtered:', filtered.length);

    if (filtered.length < 2) {
      return Response.json({ message: 'Birleştirilecek yeterli poliçe türü yok.', merges: [], total_groups: 0 });
    }

    // LLM ile benzer olanları grupla
    const names = filtered.map(pt => `${pt.id}|||${pt.name}`);
    const llmPrompt = `Aşağıdaki sigorta poliçesi türü adlarını incele. 
Sadece yazım farklılığı, ek kelimeler (örn: "Katılım", "Sigortası", "Poliçesi") veya kısaltma farkı olan türleri AYNI grup içine koy.
Gerçekten farklı ürünler AYRI gruplarda olmalı.

Poliçe Türleri (format: ID|||Ad):
${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}

Her grup için en kısa/temiz olan adı "canonical_id" ve "canonical_name" olarak seç.
Sadece 2 veya daha fazla üyesi olan grupları döndür.
"members" listesine tüm üyelerin ID ve adını ekle (canonical dahil).

JSON formatında: { "groups": [ { "canonical_id": "id", "canonical_name": "Ad", "members": [{"id": "...", "name": "..."}] } ] }`;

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
                canonical_id: { type: 'string' },
                canonical_name: { type: 'string' },
                members: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } } } }
              }
            }
          }
        }
      }
    });

    const groups = llmResult?.groups || [];
    const merges = [];

    for (const group of groups) {
      if (!group.canonical_id || !group.members || group.members.length < 2) continue;

      const canonicalType = filtered.find(pt => pt.id === group.canonical_id);
      if (!canonicalType) continue;

      const otherMembers = group.members
        .filter(m => m.id !== canonicalType.id)
        .map(m => filtered.find(pt => pt.id === m.id))
        .filter(Boolean);

      if (otherMembers.length === 0) continue;

      merges.push({
        keep: { id: canonicalType.id, name: canonicalType.name },
        remove: otherMembers.map(pt => ({ id: pt.id, name: pt.name }))
      });

      if (!dry_run) {
        for (const oldType of otherMembers) {
          const rawRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ policy_type_id: oldType.id });
          const records = parseEntityList(rawRecords);
          for (const record of records) {
            await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
              policy_type_id: canonicalType.id,
              policy_type_name: canonicalType.name
            });
          }
          await base44.asServiceRole.entities.PolicyType.delete(oldType.id);
        }
      }
    }

    return Response.json({
      dry_run,
      total_groups: merges.length,
      merges,
      message: dry_run
        ? `${merges.length} birleştirme önerisi bulundu.`
        : `${merges.length} grup başarıyla birleştirildi.`
    });

  } catch (error) {
    console.error('mergeSimilarPolicyTypes error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});