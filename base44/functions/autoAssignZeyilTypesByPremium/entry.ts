import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Fetch all policy records
    const allRecords = [];
    let skip = 0;
    const limit = 500;
    let hasMore = true;

    while (hasMore) {
      const records = await base44.entities.PolicyRecord.list('-updated_date', limit, skip);
      if (!records || records.length === 0) {
        hasMore = false;
      } else {
        allRecords.push(...records);
        skip += limit;
        if (records.length < limit) hasMore = false;
      }
    }

    // Update zeyil_type based on brüt_prim
    let updated = 0;
    let errors = 0;

    for (const record of allRecords) {
      try {
        // Only process Zeyil (endorsement) documents
        const docType = record.document_type || (String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : null);
        if (docType !== 'Zeyil') continue;

        // Get premium value
        const brutPrim = record.extracted_data?.brüt_prim || record.extracted_data?.brut_prim;
        let zeyilType = null;

        if (brutPrim !== null && brutPrim !== undefined && brutPrim !== '' && brutPrim !== 'NULL') {
          const numericValue = typeof brutPrim === 'number' ? brutPrim : parseFloat(String(brutPrim).replace(/,/g, '.'));
          if (!isNaN(numericValue)) {
            if (numericValue > 0) {
              zeyilType = 'plus';
            } else if (numericValue < 0) {
              zeyilType = 'minus';
            } else {
              zeyilType = 'zero';
            }
          } else {
            zeyilType = 'zero';
          }
        } else {
          zeyilType = 'zero';
        }

        // Update only if zeyil_type is not already set or needs correction
        if (!record.zeyil_type || record.zeyil_type !== zeyilType) {
          await base44.entities.PolicyRecord.update(record.id, { zeyil_type: zeyilType });
          updated++;
        }
      } catch (e) {
        console.error(`Error updating record ${record.id}:`, e.message);
        errors++;
      }
    }

    return Response.json({
      success: true,
      total_records: allRecords.length,
      zeyil_records: allRecords.filter(r => (r.document_type || (String(r.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : null)) === 'Zeyil').length,
      updated,
      errors,
      message: `${updated} zeyil kaydı başarıyla güncellendi. ${errors} hata oluştu.`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});