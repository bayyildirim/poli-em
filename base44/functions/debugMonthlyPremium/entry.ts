import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000);
  
  const currentYear = 2026;
  const currentMonth = 3; // April = month index 3 (0-based)
  
  let monthlyTotal = 0;
  let monthlyCount = 0;
  let negativePrims = [];
  let positivePrims = [];
  let iptalCount = 0;
  let iadeCount = 0;
  let satisCount = 0;
  
  records.forEach(r => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return;
    
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return;
    
    const year = parseInt(match[1]);
    const month = parseInt(match[2]) - 1;
    
    if (year !== currentYear || month !== currentMonth) return;
    
    monthlyCount++;
    
    // Calculate prim like getPrimTRY does
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    let result = prim * kur;
    
    const zeyilStatus = String(data['police_zeyil_adi'] || '').toLocaleLowerCase('tr-TR');
    
    // Track categories
    if (zeyilStatus.includes('iptal')) {
      iptalCount++;
      result = -Math.abs(result);
    }
    if (zeyilStatus.includes('iade')) iadeCount++;
    if (zeyilStatus.includes('satış') || zeyilStatus.includes('satis')) satisCount++;
    
    if (r.extraction_status === 'completed') {
      monthlyTotal += result;
    }
    
    if (result < 0) {
      negativePrims.push({
        id: r.id,
        file_name: r.file_name,
        brut_prim_raw: data['brüt_prim'],
        kur: kur,
        result: result,
        police_zeyil_adi: data['police_zeyil_adi'],
        zeyil_type: r.zeyil_type,
        document_type: r.document_type,
        extraction_status: r.extraction_status
      });
    }
  });
  
  // Also calculate WITHOUT iptal override (just raw prim * kur)
  let rawTotal = 0;
  let rawCount = 0;
  records.forEach(r => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return;
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return;
    const year = parseInt(match[1]);
    const month = parseInt(match[2]) - 1;
    if (year !== currentYear || month !== currentMonth) return;
    if (r.extraction_status !== 'completed') return;
    
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    rawTotal += prim * kur;
    rawCount++;
  });
  
  // Breakdown by document_type
  let policeOnlyPrim = 0;
  let policeOnlyCount = 0;
  let zeyilOnlyPrim = 0;
  let zeyilOnlyCount = 0;
  let unknownTypePrim = 0;
  let unknownTypeCount = 0;
  
  // Breakdown by police_zeyil_adi
  const byZeyilAdi = {};
  
  records.forEach(r => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return;
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return;
    const year = parseInt(match[1]);
    const month = parseInt(match[2]) - 1;
    if (year !== currentYear || month !== currentMonth) return;
    if (r.extraction_status !== 'completed') return;
    
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    const result = prim * kur;
    
    const docType = r.document_type || 'unknown';
    if (docType === 'Poliçe') { policeOnlyPrim += result; policeOnlyCount++; }
    else if (docType === 'Zeyil') { zeyilOnlyPrim += result; zeyilOnlyCount++; }
    else { unknownTypePrim += result; unknownTypeCount++; }
    
    const zeyilAdi = String(data['police_zeyil_adi'] || 'Tanımsız').trim();
    if (!byZeyilAdi[zeyilAdi]) byZeyilAdi[zeyilAdi] = { count: 0, prim: 0 };
    byZeyilAdi[zeyilAdi].count++;
    byZeyilAdi[zeyilAdi].prim += result;
  });

  return Response.json({
    period: '2026-04 (April)',
    monthlyCount,
    monthlyTotal: Math.round(monthlyTotal),
    rawTotal_without_iptal_override: Math.round(rawTotal),
    difference: Math.round(rawTotal - monthlyTotal),
    breakdown: {
      police: { count: policeOnlyCount, prim: Math.round(policeOnlyPrim) },
      zeyil: { count: zeyilOnlyCount, prim: Math.round(zeyilOnlyPrim) },
      unknown: { count: unknownTypeCount, prim: Math.round(unknownTypePrim) }
    },
    byZeyilAdi: Object.fromEntries(
      Object.entries(byZeyilAdi)
        .map(([k, v]) => [k, { count: v.count, prim: Math.round(v.prim) }])
        .sort((a, b) => b[1].prim - a[1].prim)
    ),
    iptalCount,
    iadeCount,
    satisCount,
    negativePrimsCount: negativePrims.length,
    completedInMonth: rawCount
  });
});