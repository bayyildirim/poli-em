import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Yetkiniz yok' }, { status: 403 });
    }

    // Get all policy types
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
    
    let updated = 0;
    
    for (const policyType of policyTypes) {
      const fields = policyType.extraction_fields || [];
      
      // Check if plaka already exists
      const hasPlaka = fields.some(f => f.key === 'plaka');
      
      if (!hasPlaka) {
        // Add plaka field
        const newFields = [...fields, {
          key: 'plaka',
          label: 'Plaka',
          type: 'text',
          extraction_hint: 'Araç plakası (ör: 34ABC1234)',
          is_required: false
        }];
        
        await base44.asServiceRole.entities.PolicyType.update(policyType.id, {
          extraction_fields: newFields
        });
        
        updated++;
      }
    }

    return Response.json({ success: true, updated, total: policyTypes.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});