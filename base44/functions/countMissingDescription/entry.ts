import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // pending_template ve completed durumlarında description eksik olan kayıtları say
    const statuses = ['pending_template', 'completed', 'failed'];
    const results = {};
    const samples = {};
    let totalMissing = 0;

    for (const status of statuses) {
      let offset = 0;
      const pageSize = 200;
      let missingCount = 0;
      const sampleList = [];

      while (true) {
        const batch = await base44.asServiceRole.entities.PolicyRecord.filter(
          { extraction_status: status }, '-created_date', pageSize, offset
        );
        if (!batch || batch.length === 0) break;

        for (const r of batch) {
          const desc = r.extracted_data?.description;
          if (!desc || String(desc).trim() === '') {
            missingCount++;
            if (sampleList.length < 5) {
              sampleList.push({
                id: r.id,
                file_name: r.file_name,
                company: r.company_name,
                type: r.policy_type_name
              });
            }
          }
        }

        if (batch.length < pageSize) break;
        offset += pageSize;
        if (offset > 5000) break; // güvenlik limiti
      }

      results[status] = missingCount;
      samples[status] = sampleList;
      totalMissing += missingCount;
    }

    return Response.json({
      total_missing_description: totalMissing,
      by_status: results,
      samples
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});