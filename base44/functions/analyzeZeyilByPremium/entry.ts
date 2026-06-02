import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Tüm zeyil kayıtlarını al
    const allRecords = await base44.entities.PolicyRecord.filter({ document_type: 'Zeyil' });
    
    // Zeyil türlerine göre grupla
    const zeyilGroups = {};
    
    allRecords.forEach(record => {
      const zeyilName = record.extracted_data?.police_zeyil_adi || record.zeyil_type;
      if (!zeyilName || zeyilName.trim() === '') return;
      
      const normalizedName = String(zeyilName).trim().toLocaleLowerCase('tr-TR');
      
      // Prim bilgisi
      const brutPrim = record.extracted_data?.brüt_prim || record.extracted_data?.brut_prim || 0;
      const currency = record.extracted_data?.para_birimi || 'TRY';
      const kur = record.extracted_data?.kur || 1;
      const primInTry = typeof brutPrim === 'number' ? brutPrim * kur : 0;
      
      // Zeyil türünü belirle (mevcut zeyil_type'a göre)
      const currentZeyilType = record.zeyil_type || 'unknown';
      
      if (!zeyilGroups[normalizedName]) {
        zeyilGroups[normalizedName] = {
          name: zeyilName,
          normalized: normalizedName,
          count: 0,
          primPlus: 0,
          primMinus: 0,
          primZero: 0,
          examples: [],
          companies: new Set()
        };
      }
      
      const group = zeyilGroups[normalizedName];
      group.count++;
      group.companies.add(record.company_name);
      
      // Prim durumuna göre sınıflandır
      if (primInTry > 0) {
        group.primPlus++;
      } else if (primInTry < 0) {
        group.primMinus++;
      } else {
        group.primZero++;
      }
      
      // Örnek kaydet (max 3)
      if (group.examples.length < 3) {
        group.examples.push({
          company: record.company_name,
          file: record.file_name,
          prim: primInTry,
          currency: currency,
          zeyil_type: currentZeyilType
        });
      }
    });
    
    // Sonuçları düzenle
    const results = Object.values(zeyilGroups).map(group => ({
      ...group,
      companies: Array.from(group.companies),
      suggestedCategory: getSuggestedCategory(group)
    })).sort((a, b) => b.count - a.count);
    
    return Response.json({
      success: true,
      totalZeyilRecords: allRecords.length,
      uniqueZeyilTypes: results.length,
      analysis: results
    });
    
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function getSuggestedCategory(group) {
  const total = group.count;
  const plusRatio = group.primPlus / total;
  const minusRatio = group.primMinus / total;
  const zeroRatio = group.primZero / total;
  
  if (plusRatio >= 0.7) return { category: 'plus', confidence: plusRatio };
  if (minusRatio >= 0.7) return { category: 'minus', confidence: minusRatio };
  if (zeroRatio >= 0.7) return { category: 'zero', confidence: zeroRatio };
  
  // Karışık durum
  if (plusRatio > minusRatio && plusRatio > zeroRatio) {
    return { category: 'plus', confidence: plusRatio, mixed: true };
  }
  if (minusRatio > plusRatio && minusRatio > zeroRatio) {
    return { category: 'minus', confidence: minusRatio, mixed: true };
  }
  return { category: 'zero', confidence: zeroRatio, mixed: true };
}