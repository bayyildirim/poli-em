import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 20000);
  const nullSortRecords = await base44.asServiceRole.entities.PolicyRecord.list(null, 20000);
  
  return Response.json({
    sortedCount: records.length,
    nullSortCount: nullSortRecords.length
  });
});