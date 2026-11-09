import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// Scheduled automation tarafından çağrılır — auth gerektirmez.
// Tüm şirketler için benzer poliçe türlerini otomatik birleştirir.

const parseEntityList = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try { const p = JSON.parse(raw); return Array.isArray(p) ? p : (p?.items || p?.data || []); } catch (_) { return []; }
  }
  return raw?.items || raw?.data || [];
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const rawPolicyTypes = await base44.asServiceRole.entities.PolicyType.list();
    const allPolicyTypes = parseEntityList(rawPolicyTypes);

    console.log('[autoMergePolicyTypes] allPolicyTypes count:', allPolicyTypes.length);

    if (allPolicyTypes.length < 2) {
      console.log('[autoMergePolicyTypes] Birleştirilecek yeterli poliçe türü yok.');
      return Response.json({ message: 'Birleştirilecek yeterli poliçe türü yok.', merges: [] });
    }

    const MAIN_TYPES = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];
    const names = allPolicyTypes.map(pt => `${pt.id}|||${pt.name}`);
    const mainTypesStr = MAIN_TYPES.map((t, i) => `${i}. ${t}`).join('\n');
    const llmPrompt = `Aşağıdaki sigorta poliçesi türü adlarını incele.
Sadece yazım farklılığı, ek kelimeler ("Sigortas"ı", "Poliçesi" vb.) veya kısaltma farkı olan türleri AYNI grup içine koy.
Gerçekten farklı ürünler (Kasko≠Trafik, Kasko≠DASK vb.) AYRI gruplarda olmalı.

Poliçe Türleri (format: ID|||Ad):
${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}

ANA TÜRLER LİSTESİ (indeks numarası şart):
${mainTypesStr}

**KURAL**: canonical_type_index değeri KESINLIKLE yukarıdaki liste indekslerinden (0-${MAIN_TYPES.length - 1}) BİRİ OLMALI.
Hiç başka bir isim yazma, sadece indeks yaz!

- canonical_id: grup için en temiz orijinal adın ID'si
- canonical_type_index: Yukarıdaki listede hangi ana tür - SADECE INDEKS (0 ile ${MAIN_TYPES.length - 1} arası)
- members: canonical dahil tüm grup üyeleri

Sadece 2+ üyeli grupları döndür.
JSON: { "groups": [ { "canonical_id": "id", "canonical_type_index": 0, "members": [{"id": "...", "name": "..."}] } ] }`;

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
                canonical_type_index: { type: 'integer' },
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
      if (!group.canonical_id || group.canonical_type_index === undefined || !group.members || group.members.length < 2) continue;

      const canonicalType = allPolicyTypes.find(pt => pt.id === group.canonical_id);
      if (!canonicalType) continue;
      
      // Validate index
      const typeIndex = Math.max(0, Math.min(group.canonical_type_index, MAIN_TYPES.length - 1));
      const mainTypeName = MAIN_TYPES[typeIndex];

      const otherMembers = group.members
        .filter(m => m.id !== canonicalType.id)
        .map(m => allPolicyTypes.find(pt => pt.id === m.id))
        .filter(Boolean);

      if (otherMembers.length === 0) continue;

      merges.push({
        keep: { id: canonicalType.id, name: canonicalType.name, main_type: mainTypeName },
        remove: otherMembers.map(pt => ({ id: pt.id, name: pt.name }))
      });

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