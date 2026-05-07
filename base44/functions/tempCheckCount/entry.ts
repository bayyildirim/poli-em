import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  const batch1 = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000, 0);
  const batch2 = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000, 5000);
  
  return Response.json({
    b1: batch1.length,
    b2: batch2.length,
    firstB1: batch1[0]?.id,
    firstB2: batch2[0]?.id
  });
});