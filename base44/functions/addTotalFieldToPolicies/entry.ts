import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STANDARD_FIELDS = [
  { key: 'police_no', label: 'Poliçe No', type: 'text', extraction_hint: 'Poliçe, Yenileme, Zeyil veya Ürün No alanlarından herhangi biri olabilir', is_required: false },
  { key: 'toplam', label: 'Toplam', type: 'currency', extraction_hint: 'Poliçenin toplam sigorta bedeli veya toplam teminat tutarı (sadece sayısal değer)', is_required: false },
  { key: 'plaka', label: 'Plaka', type: 'text', extraction_hint: 'Araç plaka numarası', is_required: false },
  { key: 'adi_soyadi', label: 'Adı Soyadı', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
  { key: 'başlangıç_tarihi', label: 'Başlangıç Tarihi', type: 'date', extraction_hint: 'Poliçe başlangıç tarihi (YYYY-MM-DD formatında)', is_required: false },
  { key: 'brüt_prim', label: 'Brüt Prim', type: 'currency', extraction_hint: 'Brüt prim, toplam prim tutarı (sadece sayısal değer)', is_required: false },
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

    // Add missing standard fields
    const toAdd = STANDARD_FIELDS.filter(f => !existingKeys.has(f.key));

    if (toAdd.length > 0) {
      // Rebuild fields in the standard order
      const newFields = STANDARD_FIELDS.map(sf => {
        const found = existing.find(e => e.key === sf.key);
        return found || sf;
      });
      // Append any extra custom fields not in standard list
      existing.forEach(e => {
        if (!STANDARD_FIELDS.find(sf => sf.key === e.key)) {
          newFields.push(e);
        }
      });

      await base44.asServiceRole.entities.PolicyType.update(pt.id, {
        extraction_fields: newFields
      });
      updated++;
    }
  }

  return Response.json({ success: true, updated, total: policyTypes.length });
});