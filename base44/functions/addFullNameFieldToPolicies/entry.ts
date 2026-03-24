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
      
      // Check if adi_soyadi already exists
      const hasField = extractionFields.some(f => f.key === 'adi_soyadi');
      
      if (!hasField) {
        // Add the field
        const newFields = [
          ...extractionFields,
          {
            key: 'adi_soyadi',
            label: 'Adı Soyadı',
            type: 'text',
            extraction_hint: 'Poliçede kişinin tam adı ve soyadı',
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
      message: `${updated} policy type'a adi_soyadi alanı eklendi`,
      total: policyTypes.length,
      updated
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});