import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const allRecords = [];
    let skip = 0;
    const limit = 1000;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      allRecords.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    // Şirket + Poliçe No + Zeyil No + Yenileme No kombinasyonuna göre grup oluştur
    const groupMap = new Map();

    for (const record of allRecords) {
      if (!record.company_id || !record.extracted_data?.police_no) continue;

      const policeNo = String(record.extracted_data.police_no).trim().toLowerCase('tr-TR');
      const zeyilNo = String(record.extracted_data?.zeyil_no || 'no-zeyil').trim().toLowerCase('tr-TR');
      const yenilemNo = String(record.extracted_data?.ürün_no || record.extracted_data?.yenileme_no || 'no-yenileme').trim().toLowerCase('tr-TR');

      const groupKey = `${record.company_id}|${policeNo}|${zeyilNo}|${yenilemNo}`;

      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, []);
      }
      groupMap.get(groupKey).push(record);
    }

    // Aynı kombinasyonda birden fazla poliçesi olan ve aynı template number kullanan grupları bul
    const problematic = [];

    Array.from(groupMap.entries()).forEach(([key, records]) => {
      if (records.length >= 2) {
        const templates = new Set(records.map(r => r.used_template_number));
        
        // Tüm poliçelerin aynı template numarasını kullanıyorsa sorun var
        if (templates.size === 1) {
          const templateNum = records[0].used_template_number;
          problematic.push({
            group_key: key,
            company_name: records[0].company_name,
            police_no: records[0].extracted_data?.police_no,
            count: records.length,
            shared_template: templateNum,
            records: records.map(r => ({
              id: r.id,
              file_name: r.file_name,
              branch_name: r.branch_name,
              created_date: r.created_date,
              extraction_status: r.extraction_status
            }))
          });
        }
      }
    });

    problematic.sort((a, b) => b.count - a.count);

    return Response.json({
      success: true,
      total_records: allRecords.length,
      problematic_groups: problematic.length,
      problematic_records_count: problematic.reduce((sum, g) => sum + g.count, 0),
      issues: problematic.slice(0, 50)
    });
  } catch (error) {
    console.error('[VALIDATE-TEMPLATES] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});