import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { batch_size = 100, _pending_ids, _total } = await req.json().catch(() => ({}));

    // İlk çağrı: toplam kayıt sayısını çek
    let totalZeyilRecords = _total || 0;
    let processedCount = 0;
    let updated = 0;
    let errors = 0;
    let done = false;

    // İlk batch için kayıtları çek
    let recordsToProcess = _pending_ids || [];
    if (recordsToProcess.length === 0) {
      // İlk çağrı: tüm zeyil kayıtlarını bul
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

      // Sadece zeyil kayıtlarını filtrele
      const zeyilRecords = allRecords.filter(r => {
        const docType = r.document_type || (String(r.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : null);
        return docType === 'Zeyil';
      });

      totalZeyilRecords = zeyilRecords.length;
      recordsToProcess = zeyilRecords.map(r => r.id);
    }

    // Bu batch için kayıtları işle
    const batchIds = recordsToProcess.slice(0, batch_size);
    const remainingIds = recordsToProcess.slice(batch_size);

    for (const recordId of batchIds) {
      try {
        const record = await base44.entities.PolicyRecord.filter({ id: recordId }, null, 1);
        if (!record || record.length === 0) continue;
        
        const r = record[0];
        const brutPrim = r.extracted_data?.brüt_prim || r.extracted_data?.brut_prim;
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

        if (!r.zeyil_type || r.zeyil_type !== zeyilType) {
          await base44.entities.PolicyRecord.update(recordId, { zeyil_type: zeyilType });
          updated++;
        }

        processedCount++;
      } catch (e) {
        console.error(`Error updating record ${recordId}:`, e.message);
        errors++;
        processedCount++;
      }
    }

    done = remainingIds.length === 0;

    return Response.json({
      success: true,
      total: totalZeyilRecords,
      processed: processedCount,
      updated,
      errors,
      remaining: remainingIds.length,
      done,
      _pending_ids: remainingIds,
      message: done ? `${updated} zeyil kaydı güncellendi. ${errors} hata.` : `İşleniyor: ${processedCount}/${totalZeyilRecords}...`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});