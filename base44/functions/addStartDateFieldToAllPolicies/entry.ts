import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
    let updated = 0;

    for (const pt of policyTypes) {
      const fields = pt.extraction_fields || [];
      
      // Check if başlangıç_tarihi already exists
      const hasStartDate = fields.some(f => 
        f.key.toLowerCase() === 'başlangıç_tarihi' || 
        f.key.toLowerCase() === 'baslangic_tarihi'
      );

      if (!hasStartDate) {
        fields.push({
          key: 'başlangıç_tarihi',
          label: 'B.TARİHİ',
          type: 'date',
          extraction_hint: 'Poliçenin başladığı tarih',
          is_required: false
        });

        await base44.asServiceRole.entities.PolicyType.update(pt.id, {
          extraction_fields: fields
        });
        updated++;
      }
    }

    return Response.json({ 
      success: true, 
      message: `${updated} poliçe türüne başlangıç tarihi alanı eklendi`,
      total: policyTypes.length
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});