import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const fieldMappings = [
  { key: "baslangic_tarihi", label: "Başlangıç Tarihi", type: "date", extraction_hint: "Poliçenin başlangıç tarihi" },
  { key: "adi_soyadi", label: "Adı Soyadı", type: "text", extraction_hint: "Sigortalının adı ve soyadı" },
  { key: "sigortali_adi", label: "Sigortalı Adı", type: "text", extraction_hint: "Sigortalının adı" },
  { key: "police_no", label: "Poliçe No", type: "text", extraction_hint: "Poliçe numarası" },
  { key: "plaka", label: "Plaka", type: "text", extraction_hint: "Araç plakası" },
  { key: "arac_plaka", label: "Araç Plakası", type: "text", extraction_hint: "Araç plakası" },
  { key: "prim", label: "Prim", type: "currency", extraction_hint: "Sigorta primi" },
  { key: "brüt_prim", label: "Brüt Prim", type: "currency", extraction_hint: "Brüt sigorta primi" },
  { key: "prim_tutarı", label: "Prim Tutarı", type: "currency", extraction_hint: "Sigorta primi tutarı" }
];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin yetkisi gerekli' }, { status: 403 });
    }

    const policyTypes = await base44.entities.PolicyType.list();
    let updated = 0;

    for (const pt of policyTypes) {
      const existingKeys = new Set(pt.extraction_fields?.map(f => f.key) || []);
      const fieldsToAdd = fieldMappings.filter(f => !existingKeys.has(f.key));

      if (fieldsToAdd.length > 0) {
        const newFields = [...(pt.extraction_fields || []), ...fieldsToAdd];
        await base44.entities.PolicyType.update(pt.id, { extraction_fields: newFields });
        updated++;
      }
    }

    return Response.json({
      message: `${updated} adet PolicyType güncellendi`,
      total: policyTypes.length,
      fieldsAdded: fieldMappings.length
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});