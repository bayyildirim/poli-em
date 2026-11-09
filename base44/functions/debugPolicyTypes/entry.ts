import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const records = await base44.entities.PolicyRecord.list('-created_date', 20);
    
    const completed = records.filter(r => r.extraction_status === 'completed');
    
    // Test all possible field name variations
    const premiumValues = completed.map(r => {
      const data = r.extracted_data || {};
      const allKeys = Object.keys(data);
      const premiumKey = allKeys.find(k => k.includes('prim'));
      return {
        file: r.file_name,
        keys: allKeys,
        premiumKey: premiumKey,
        premiumValue: premiumKey ? data[premiumKey] : null
      };
    });
    
    const total = completed.reduce((sum, r) => {
      const data = r.extracted_data || {};
      const key = Object.keys(data).find(k => k.includes('prim'));
      const val = key ? data[key] : 0;
      return sum + (typeof val === 'number' ? val : 0);
    }, 0);
    
    return Response.json({
      totalCompleted: completed.length,
      premiumValues,
      calculatedTotal: total
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});