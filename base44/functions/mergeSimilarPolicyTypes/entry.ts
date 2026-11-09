import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const { company_id, dry_run = true } = body;

  try {
    // Pagination ile çek — extraction_fields büyük olduğundan list() 64KB'da truncate oluyor
    let allPolicyTypes = [];
    let skip = 0;
    const pageSize = 20;
    while (true) {
      const page = await base44.asServiceRole.entities.PolicyType.filter({}, '-created_date', pageSize, skip);
      const items = Array.isArray(page) ? page : (typeof page === 'string' ? (() => { try { const p = JSON.parse(page); return Array.isArray(p) ? p : []; } catch(_) { return []; } })() : []);
      if (items.length === 0) break;
      allPolicyTypes.push(...items.map(pt => ({ id: pt.id, name: pt.name, company_id: pt.company_id })));
      if (items.length < pageSize) break;
      skip += pageSize;
    }
    console.log('allPolicyTypes count:', allPolicyTypes.length);

    const filtered = company_id ? allPolicyTypes.filter(pt => pt.company_id === company_id) : allPolicyTypes;

    if (filtered.length < 2) {
      return Response.json({ message: 'Birleştirilecek yeterli poliçe türü yok.', merges: [], total_groups: 0 });
    }

    const MAIN_TYPES = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];

    // Şirket bazlı gruplandır
    const byCompany = {};
    for (const pt of filtered) {
      if (!byCompany[pt.company_id]) byCompany[pt.company_id] = [];
      byCompany[pt.company_id].push(pt);
    }

    const allMerges = [];

    for (const [cid, companyTypes] of Object.entries(byCompany)) {
      if (companyTypes.length < 2) continue;

      const names = companyTypes.map(pt => `${pt.id}|||${pt.name}`);
      const mainTypesStr = MAIN_TYPES.map((t, i) => `${i}. ${t}`).join('\n');
      const llmResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `Aşağıdaki sigorta poliçesi türü adlarını incele.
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
JSON: { "groups": [ { "canonical_id": "id", "canonical_type_index": 0, "members": [{"id": "...", "name": "..."}] } ] }`,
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
      console.log(`Company ${cid}: ${companyTypes.length} types → ${groups.length} merge groups`);

      for (const group of groups) {
        if (!group.canonical_id || group.canonical_type_index === undefined || !group.members || group.members.length < 2) continue;
        const canonicalType = companyTypes.find(pt => pt.id === group.canonical_id);
        if (!canonicalType) continue;
        
        // Validate index
        const typeIndex = Math.max(0, Math.min(group.canonical_type_index, MAIN_TYPES.length - 1));
        const mainTypeName = MAIN_TYPES[typeIndex];
        
        const otherMembers = group.members
          .filter(m => m.id !== canonicalType.id)
          .map(m => companyTypes.find(pt => pt.id === m.id))
          .filter(Boolean);
        if (otherMembers.length === 0) continue;

        allMerges.push({
          keep: { id: canonicalType.id, name: canonicalType.name, main_type: mainTypeName },
          remove: otherMembers.map(pt => ({ id: pt.id, name: pt.name }))
        });

        if (!dry_run) {
          for (const oldType of otherMembers) {
            // Pagination ile kayıtları güncelle
            let recSkip = 0;
            while (true) {
              const recPage = await base44.asServiceRole.entities.PolicyRecord.filter({ policy_type_id: oldType.id }, null, 50, recSkip);
              const records = Array.isArray(recPage) ? recPage : (typeof recPage === 'string' ? (() => { try { const p = JSON.parse(recPage); return Array.isArray(p) ? p : []; } catch(_) { return []; } })() : []);
              if (records.length === 0) break;
              for (const record of records) {
                await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
                  policy_type_id: canonicalType.id,
                  policy_type_name: canonicalType.name
                });
              }
              if (records.length < 50) break;
              recSkip += 50;
            }
            await base44.asServiceRole.entities.PolicyType.delete(oldType.id);
          }
        }
      }
    }

    return Response.json({
      dry_run,
      total_groups: allMerges.length,
      merges: allMerges,
      message: dry_run ? `${allMerges.length} birleştirme önerisi bulundu.` : `${allMerges.length} grup başarıyla birleştirildi.`
    });

  } catch (error) {
    console.error('ERROR:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});