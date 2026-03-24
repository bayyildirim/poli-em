import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const records = await base44.entities.PolicyRecord.list('-created_date', 20);
    
    const completed = records.filter(r => r.extraction_status === 'completed');
    
    const result = {
      totalCompleted: completed.length,
      completedSamples: completed.slice(0, 5).map(r => ({
        file_name: r.file_name,
        extracted_data_keys: Object.keys(r.extracted_data || {}),
        extracted_data: r.extracted_data
      }))
    };
    
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});