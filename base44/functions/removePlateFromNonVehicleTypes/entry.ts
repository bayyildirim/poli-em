import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Araç dışı poliçe türleri — bu türlerde plaka alanı olmamalı
const NON_VEHICLE_KEYWORDS = [
  'dask', 'sağlık', 'saglik', 'seyahat', 'konut', 'hayat', 'ferdi', 'kaza',
  'yangın', 'yangin', 'deprem', 'sorumluluk', 'mesuliyet', 'imm', 'emeklilik',
  'nakliyat', 'mühendislik', 'muhendislik', 'hukuki', 'koruma', 'destek',
  'tamamlayıcı', 'tamamlayici', 'bireysel', 'grup', 'kritik', 'hastalık',
  'hastalik', 'işyeri', 'isyeri', 'eğitim', 'egitim'
];

const PLAKA_KEYS = ['plaka', 'arac_plaka', 'araç_plaka'];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
  
  const results = [];

  for (const pt of policyTypes) {
    const nameLower = (pt.name || '').toLocaleLowerCase('tr-TR');
    const isNonVehicle = NON_VEHICLE_KEYWORDS.some(kw => nameLower.includes(kw));
    
    if (!isNonVehicle) continue;
    if (!Array.isArray(pt.extraction_fields) || pt.extraction_fields.length === 0) continue;
    
    const originalCount = pt.extraction_fields.length;
    const filtered = pt.extraction_fields.filter(f => !PLAKA_KEYS.includes((f.key || '').toLowerCase()));
    
    if (filtered.length === originalCount) continue; // no plaka field found
    
    await base44.asServiceRole.entities.PolicyType.update(pt.id, { extraction_fields: filtered });
    results.push({
      id: pt.id,
      name: pt.name,
      removed: originalCount - filtered.length,
    });
  }

  return Response.json({
    success: true,
    updated: results.length,
    details: results,
  });
});