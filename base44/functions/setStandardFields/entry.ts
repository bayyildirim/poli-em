import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STANDARD_FIELDS = [
  { key: "police_no", label: "Poliçe No", type: "text", extraction_hint: "Poliçe, Yenileme veya Zeyil Numarası" },
  { key: "plaka", label: "Plaka", type: "text", extraction_hint: "Araç Plakası (Eğer araçla ilgili değilse boş bırak)" },
  { key: "adi_soyadi", label: "Adı Soyadı", type: "text", extraction_hint: "Sigortalı veya Ettiren Adı Soyadı" },
  { key: "baslangic_tarihi", label: "Başlangıç Tarihi", type: "date", extraction_hint: "Poliçe başlangıç tarihi (YYYY-MM-DD)" },
  { key: "brüt_prim", label: "Brüt Prim", type: "number", extraction_hint: "Sadece sayısal değer (örn: 15000.50)" }
];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (user?.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
  let updated = 0;

  for (const pt of policyTypes) {
    const existing = pt.extraction_fields || [];
    const existingKeys = new Set(existing.map(f => f.key));

    const missingKeys = STANDARD_FIELDS.filter(f => !existingKeys.has(f.key));
    if (missingKeys.length > 0) {
      // Build new fields: standard order first, then any extra custom fields
      const standardKeys = new Set(STANDARD_FIELDS.map(f => f.key));
      const extras = existing.filter(e => !standardKeys.has(e.key));
      const newFields = STANDARD_FIELDS.map(sf => {
        const found = existing.find(e => e.key === sf.key);
        return found || sf;
      }).concat(extras);

      await base44.asServiceRole.entities.PolicyType.update(pt.id, {
        extraction_fields: newFields
      });
      updated++;
    }
  }

  return Response.json({ success: true, updated, total: policyTypes.length });
});