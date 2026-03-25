import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const REQUIRED_FIELDS = [
  {
    key: 'police_no',
    label: 'Poliçe No',
    type: 'text',
    extraction_hint: 'Poliçe, Yenileme, Zeyil veya Ürün No alanlarından herhangi biri olabilir',
    is_required: false
  },
  {
    key: 'brüt_prim',
    label: 'Brüt Prim',
    type: 'currency',
    extraction_hint: 'Brüt prim, toplam prim tutarı (sadece sayısal değer)',
    is_required: false
  },
  {
    key: 'plaka',
    label: 'Plaka',
    type: 'text',
    extraction_hint: 'Araç plaka numarası',
    is_required: false
  },
  {
    key: 'adi_soyadi',
    label: 'Adı Soyadı',
    type: 'text',
    extraction_hint: 'Sigortalının adı ve soyadı',
    is_required: false
  },
  {
    key: 'başlangıç_tarihi',
    label: 'Başlangıç Tarihi',
    type: 'date',
    extraction_hint: 'Poliçe başlangıç tarihi (YYYY-MM-DD formatında)',
    is_required: false
  }
];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const user = await base44.auth.me();
  if (user?.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
  let updatedCount = 0;

  for (const pt of policyTypes) {
    const existingFields = pt.extraction_fields || [];
    const existingKeys = new Set(existingFields.map(f => f.key));

    const missingFields = REQUIRED_FIELDS.filter(f => !existingKeys.has(f.key));

    if (missingFields.length > 0) {
      await base44.asServiceRole.entities.PolicyType.update(pt.id, {
        extraction_fields: [...existingFields, ...missingFields]
      });
      updatedCount++;
    }
  }

  return Response.json({
    success: true,
    total: policyTypes.length,
    updated: updatedCount
  });
});