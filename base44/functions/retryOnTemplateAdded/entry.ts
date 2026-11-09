import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    let body = {};
    try { body = await req.json(); } catch (_) {}

    const templateData = body?.data;
    const eventType = body?.event?.type;

    if (eventType !== 'create' || !templateData) {
      return Response.json({ skipped: true, reason: 'Not a create event or no data' });
    }

    const companyId = templateData.company_id;
    const policyTypeId = templateData.policy_type_id;

    if (!companyId) {
      return Response.json({ skipped: true, reason: 'Template has no company_id' });
    }

    // pending_template durumundaki kayıtları bul (aynı şirket)
    const pendingRecords = await base44.asServiceRole.entities.PolicyRecord.filter(
      { extraction_status: 'pending_template', company_id: companyId },
      '-created_date',
      200
    );

    if (pendingRecords.length === 0) {
      return Response.json({ skipped: true, reason: 'No pending_template records for this company', company_id: companyId });
    }

    // Eğer şablonun policy_type_id'si varsa, sadece aynı türdeki kayıtları eşleştir
    // Yoksa tüm şirket kayıtlarını eşleştir
    const matchingRecords = policyTypeId
      ? pendingRecords.filter(r => r.policy_type_id === policyTypeId || !r.policy_type_id)
      : pendingRecords;

    if (matchingRecords.length === 0) {
      return Response.json({ skipped: true, reason: 'No matching pending_template records', company_id: companyId, policy_type_id: policyTypeId });
    }

    // Eşleşen kayıtları pending'e çevir — mevcut "Pending Policy Extraction" otomasyonu bunları otomatik işleyecek
    let updatedCount = 0;
    for (const record of matchingRecords) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      });
      updatedCount++;
    }

    console.log(`Template added for company ${companyId}, ${updatedCount} records set to pending`);

    return Response.json({
      success: true,
      company_id: companyId,
      policy_type_id: policyTypeId || null,
      updated_count: updatedCount,
      total_pending_template: pendingRecords.length
    });
  } catch (error) {
    console.error('retryOnTemplateAdded error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});