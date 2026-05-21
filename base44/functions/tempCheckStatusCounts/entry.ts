import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    
    const limit = 500;
    let skip = 0;
    let batch = [];
    const statusCounts = {};

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      for (const r of batch) {
          statusCounts[r.extraction_status] = (statusCounts[r.extraction_status] || 0) + 1;
      }
      skip += limit;
    } while (batch.length === limit);

    return Response.json({ statusCounts });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});