import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000);
  const policyTypes = await base44.asServiceRole.entities.PolicyType.list();

  const retryable = [];

  for (const r of records) {
    // Skip if already processing
    if (['failed', 'processing'].includes(r.extraction_status)) {
      retryable.push({
        id: r.id,
        file_name: r.file_name,
        company_name: r.company_name,
        branch_name: r.branch_name,
        policy_type_name: r.policy_type_name,
        extraction_status: r.extraction_status,
        reason: r.extraction_status === 'failed' ? 'Hatalı' : 'İşleniyor (takılı)',
      });
      continue;
    }

    // Check completed but with empty columns
    if (r.extraction_status === 'completed') {
      const data = r.extracted_data || {};
      const pt = r.policy_type_id ? policyTypes.find(p => p.id === r.policy_type_id) : null;
      
      let hasEmpty = false;
      let missingFields = [];

      if (pt && Array.isArray(pt.extraction_fields) && pt.extraction_fields.length > 0) {
        for (const field of pt.extraction_fields) {
          const val = data[field.key];
          if (val == null || val === '' || val === 'NULL') {
            hasEmpty = true;
            missingFields.push(field.label || field.key);
          }
        }
      }

      if (hasEmpty) {
        retryable.push({
          id: r.id,
          file_name: r.file_name,
          company_name: r.company_name,
          branch_name: r.branch_name,
          policy_type_name: r.policy_type_name,
          extraction_status: r.extraction_status,
          reason: `Eksik alanlar: ${missingFields.join(', ')}`,
        });
      }
    }
  }

  return Response.json({
    total: retryable.length,
    records: retryable,
  });
});