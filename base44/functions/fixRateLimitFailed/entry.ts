import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Tüm alanları dolu olan ama "Rate limit exceeded" hatası ile failed kalan kayıtları completed'e çeker
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Rate limit hatası ile failed olan kayıtları bul
    const failedRecords = await base44.asServiceRole.entities.PolicyRecord.filter(
      { extraction_status: 'failed' },
      null,
      500
    );

    const rateLimitFailed = failedRecords.filter(r =>
      r.extraction_error === 'Rate limit exceeded'
    );

    const REQUIRED_FIELDS = ['tanzim_tarihi', 'para_birimi'];

    let fixed = 0;
    let skipped = 0;

    for (const record of rateLimitFailed) {
      const data = record.extracted_data || {};
      const hasRequiredFields = REQUIRED_FIELDS.every(f => data[f] != null && data[f] !== '');
      const hasCompany = !!record.company_id;
      const hasType = !!record.policy_type_id;
      const hasDocType = !!record.document_type;

      if (hasRequiredFields && hasCompany && hasType && hasDocType) {
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: 'completed',
          extraction_error: null
        });
        fixed++;
      } else {
        skipped++;
      }
    }

    return Response.json({
      success: true,
      total_rate_limit_failed: rateLimitFailed.length,
      fixed,
      skipped
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});