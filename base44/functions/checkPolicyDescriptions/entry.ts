import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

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

    const records = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);
    
    const stats = {
      total: records.length,
      with_description: 0,
      without_description: 0,
      by_company: {},
      sample_with: null,
      sample_without: null
    };

    for (const record of records) {
      const hasDescription = record.extracted_data?.description && 
                            String(record.extracted_data.description).trim().length > 0;
      
      if (hasDescription) {
        stats.with_description++;
        if (!stats.sample_with) {
          stats.sample_with = {
            policy_name: record.policy_type_name,
            company: record.company_name,
            description: record.extracted_data.description
          };
        }
      } else {
        stats.without_description++;
        if (!stats.sample_without) {
          stats.sample_without = {
            policy_name: record.policy_type_name,
            company: record.company_name
          };
        }
      }

      if (!stats.by_company[record.company_name]) {
        stats.by_company[record.company_name] = { with: 0, without: 0 };
      }
      if (hasDescription) {
        stats.by_company[record.company_name].with++;
      } else {
        stats.by_company[record.company_name].without++;
      }
    }

    return Response.json(stats);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});