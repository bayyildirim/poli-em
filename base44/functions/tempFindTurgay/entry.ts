import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ company_name: 'ALLİANZ' }, null, 1000);
    const matches = allRecords.filter(r => 
      (r.extracted_data?.police_no || '').includes('0001011007075413') ||
      (r.file_name || '').includes('0001011007075413') ||
      (r.file_name || '').includes('271-25-04') ||
      (r.file_name || '').includes('320-25-04')
    );

    return Response.json({
      matches: matches.map(r => ({
        id: r.id,
        file_name: r.file_name,
        company_name: r.company_name,
        police_no: r.extracted_data?.police_no,
        zeyil_no: r.extracted_data?.zeyil_no,
        brut_prim: r.extracted_data?.brüt_prim || r.extracted_data?.brut_prim,
        description: r.extracted_data?.description,
        template_number: r.used_template_number
      }))
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});