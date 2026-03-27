import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Tüm kayıtları pagination ile al
    const allRecords = [];
    let pageSize = 500;
    let skip = 0;
    let hasMore = true;

    while (hasMore) {
      try {
        const batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', pageSize, skip);
        if (!batch || batch.length === 0) {
          hasMore = false;
        } else {
          allRecords.push(...batch);
          skip += pageSize;
        }
      } catch (e) {
        hasMore = false;
      }
    }

    const records = allRecords;

    // file_name'e göre grupla
    const grouped = {};
    records.forEach(record => {
      const fileName = record.file_name || 'unnamed';
      if (!grouped[fileName]) {
        grouped[fileName] = [];
      }
      grouped[fileName].push(record);
    });

    // Çift kayıtları (1'den fazla kaydı olan) bul
    const duplicates = Object.entries(grouped)
      .filter(([_, records]) => records.length > 1)
      .map(([fileName, records]) => ({
        file_name: fileName,
        count: records.length,
        records: records.map(r => ({
          id: r.id,
          created_date: r.created_date,
          extraction_status: r.extraction_status,
          company_name: r.company_name,
          branch_name: r.branch_name,
          policy_type_name: r.policy_type_name
        }))
      }))
      .sort((a, b) => b.count - a.count);

    return Response.json({
      total_records: records.length,
      duplicate_files: duplicates.length,
      total_duplicate_records: duplicates.reduce((sum, d) => sum + d.count, 0),
      duplicates
    });
  } catch (error) {
    console.error('Error finding duplicates:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});