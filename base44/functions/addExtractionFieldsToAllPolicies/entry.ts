import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }
    
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list('', 100);
    
    const extractionFields = [
      {
        key: 'police_no',
        label: 'Poliçe No',
        type: 'text',
        extraction_hint: 'Poliçe numarası',
        is_required: false
      },
      {
        key: 'bürt_prim',
        label: 'BRÜT PRİM',
        type: 'currency',
        extraction_hint: 'Brüt prim tutarı',
        is_required: false
      }
    ];
    
    let updated = 0;
    
    for (const pt of policyTypes) {
      // Merge with existing fields to avoid duplicates
      const existingKeys = (pt.extraction_fields || []).map(f => f.key);
      const fieldsToAdd = extractionFields.filter(f => !existingKeys.includes(f.key));
      
      const newFields = [...(pt.extraction_fields || []), ...fieldsToAdd];
      
      await base44.asServiceRole.entities.PolicyType.update(pt.id, {
        extraction_fields: newFields
      });
      
      updated++;
    }
    
    return Response.json({
      success: true,
      message: `${updated} poliçe türüne alanlar eklendi`,
      updated: updated
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});