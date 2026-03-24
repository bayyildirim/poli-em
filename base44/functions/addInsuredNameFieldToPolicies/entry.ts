import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const policyTypes = await base44.entities.PolicyType.list();
    let updated = 0;

    for (const policyType of policyTypes) {
      const extractionFields = policyType.extraction_fields || [];
      
      // Check if sigortalı_adı already exists
      const hasField = extractionFields.some(f => f.key === 'sigortalı_adı');
      
      if (!hasField) {
        // Add the field
        const newFields = [
          ...extractionFields,
          {
            key: 'sigortalı_adı',
            label: 'Sigortalı Adı',
            type: 'text',
            extraction_hint: 'Poliçede sigortalı kişinin adı',
            is_required: false
          }
        ];

        await base44.entities.PolicyType.update(policyType.id, {
          extraction_fields: newFields
        });
        updated++;
      }
    }

    return Response.json({
      message: `${updated} policy type'a sigortalı_adı alanı eklendi`,
      total: policyTypes.length,
      updated
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});