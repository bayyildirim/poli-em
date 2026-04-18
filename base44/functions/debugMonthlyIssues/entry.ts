import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000);
  
  const currentYear = 2026;
  const currentMonth = 3; // April (0-based)

  const getPrim = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    return prim * kur;
  };

  const isThisMonth = (dateStr) => {
    if (!dateStr) return false;
    const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m && parseInt(m[1]) === currentYear && parseInt(m[2]) - 1 === currentMonth;
  };

  const getTanzim = (r) => {
    const d = r.extracted_data || {};
    return d['tanzim_tarihi'] || d['düzenleme_tarihi'] || d['duzenleme_tarihi'] || '';
  };

  const getBaslangic = (r) => {
    const d = r.extracted_data || {};
    return d['baslangic_tarihi'] || d['başlangıç_tarihi'] || '';
  };

  // 1. Çift kayıtlar
  const fileNameMap = {};
  records.forEach(r => {
    const tanzim = getTanzim(r);
    if (!isThisMonth(tanzim) || r.extraction_status !== 'completed') return;
    const fn = r.file_name || '';
    if (!fileNameMap[fn]) fileNameMap[fn] = [];
    fileNameMap[fn].push(r);
  });
  const duplicates = Object.entries(fileNameMap)
    .filter(([_, arr]) => arr.length > 1)
    .map(([fn, arr]) => ({
      file_name: fn,
      count: arr.length,
      records: arr.map(r => ({
        id: r.id,
        company: r.company_name,
        branch: r.branch_name,
        prim: Math.round(getPrim(r)),
        tanzim: getTanzim(r),
        document_type: r.document_type,
        zeyil_type: r.zeyil_type,
        police_zeyil_adi: r.extracted_data?.police_zeyil_adi,
        created: r.created_date
      }))
    }));

  // 2. Tanzim ≠ Başlangıç
  const mismatch = [];
  records.forEach(r => {
    const tanzim = getTanzim(r);
    if (!isThisMonth(tanzim) || r.extraction_status !== 'completed') return;
    const baslangic = getBaslangic(r);
    if (!baslangic) return;
    if (!isThisMonth(baslangic)) {
      mismatch.push({
        id: r.id,
        file_name: r.file_name,
        company: r.company_name,
        branch: r.branch_name,
        prim: Math.round(getPrim(r)),
        tanzim_tarihi: tanzim,
        baslangic_tarihi: baslangic,
        document_type: r.document_type,
        police_zeyil_adi: r.extracted_data?.police_zeyil_adi
      });
    }
  });

  // 3. Tanımsız belge türü
  const unknownType = [];
  records.forEach(r => {
    const tanzim = getTanzim(r);
    if (!isThisMonth(tanzim) || r.extraction_status !== 'completed') return;
    if (!r.document_type) {
      unknownType.push({
        id: r.id,
        file_name: r.file_name,
        company: r.company_name,
        branch: r.branch_name,
        prim: Math.round(getPrim(r)),
        tanzim_tarihi: tanzim,
        police_zeyil_adi: r.extracted_data?.police_zeyil_adi,
        zeyil_type: r.zeyil_type,
        policy_type_name: r.policy_type_name
      });
    }
  });

  return Response.json({
    duplicates: { total_extra_prim: Math.round(duplicates.reduce((s, d) => s + d.records.slice(1).reduce((ss, r) => ss + r.prim, 0), 0)), items: duplicates },
    tanzim_mismatch: { total_prim: Math.round(mismatch.reduce((s, r) => s + r.prim, 0)), count: mismatch.length, items: mismatch },
    unknown_document_type: { total_prim: Math.round(unknownType.reduce((s, r) => s + r.prim, 0)), count: unknownType.length, items: unknownType }
  });
});