import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Son 500 kaydı al (timeout önlemek için)
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 500);

    // file_name'e göre grupla ve sadece çiftleri bul
    const fileNames = {};
    records.forEach(record => {
      const fileName = record.file_name || 'unnamed';
      if (!fileNames[fileName]) fileNames[fileName] = [];
      fileNames[fileName].push(record);
    });

    const duplicates = Object.entries(fileNames)
      .filter(([_, recs]) => recs.length > 1)
      .map(([fileName, recs]) => ({
        file_name: fileName,
        count: recs.length,
        records: recs.map(r => ({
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