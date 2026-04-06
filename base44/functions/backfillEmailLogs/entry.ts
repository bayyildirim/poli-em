import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // Get last 50 records (covers the 33 recent uploads)
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 50);

    await wait(1500);

    // Get existing email logs to avoid duplicates
    const existingLogs = await base44.asServiceRole.entities.EmailLog.list('-created_date', 200);
    const loggedRecordIds = new Set(existingLogs.map(l => l.policy_record_id).filter(Boolean));

    await wait(1500);

    // Get notification email
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'policy_notification_email' });
    const toEmail = settings?.[0]?.value?.trim() || '';

    let created = 0;
    let skipped = 0;

    for (const r of records) {
      if (loggedRecordIds.has(r.id)) {
        skipped++;
        continue;
      }
      if (r.extraction_status !== 'completed') {
        continue;
      }

      const ed = r.extracted_data || {};
      const typeName = String(r.policy_type_name || '').toLocaleLowerCase('tr-TR');
      const sigortali = ed.adi_soyadi || ed.sigortali_adi || ed.ad_soyad || '';
      const brutPrim = typeof ed['brüt_prim'] === 'number' ? ed['brüt_prim'] : null;
      const paraBirimi = ed.para_birimi || 'TRY';

      // Determine if it would have been skipped or sent
      let status = 'sent';
      let skipReason = '';

      if (r.document_type === 'Zeyil') {
        status = 'skipped';
        skipReason = 'Zeyil belgesi';
      } else if (typeName.includes('trafik') || typeName.includes('karayolları') || typeName.includes('zorunlu mali') || typeName.includes('yeşil kart')) {
        status = 'skipped';
        skipReason = 'Trafik poliçesi';
      } else if (typeName.includes('dask') || typeName.includes('doğal afet')) {
        status = 'skipped';
        skipReason = 'DASK poliçesi';
      } else if (!toEmail) {
        status = 'skipped';
        skipReason = 'Email adresi yapılandırılmamış';
      }

      await wait(800);
      await base44.asServiceRole.entities.EmailLog.create({
        policy_record_id: r.id,
        to_email: status === 'sent' ? toEmail : '',
        subject: status === 'sent' ? `Yeni Poliçe: ${r.company_name || '-'} - ${r.policy_type_name || '-'} - ${sigortali}` : '',
        status,
        skip_reason: skipReason,
        company_name: r.company_name || '',
        branch_name: r.branch_name || '',
        policy_type_name: r.policy_type_name || '',
        sigortali,
        brut_prim: brutPrim,
        para_birimi: paraBirimi,
        file_name: r.file_name || '',
      });
      created++;
    }

    return Response.json({ success: true, created, skipped, total_records: records.length });
  } catch (error) {
    console.error('Backfill error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});