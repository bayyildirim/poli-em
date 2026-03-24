import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const records = await base44.entities.PolicyRecord.list('-created_date', 5);
    
    const withData = records.filter(r => r.extracted_data && Object.keys(r.extracted_data).length > 0);
    
    const result = {
      recordsWithData: withData.map(r => ({
        file_name: r.file_name,
        extracted_data: r.extracted_data
      }))
    };
    
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});