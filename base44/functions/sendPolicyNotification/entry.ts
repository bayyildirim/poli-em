import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json();
    const { event, data } = body;

    const logSkip = async (reason, recordData) => {
      try {
        const ed = recordData?.extracted_data || {};
        await base44.asServiceRole.entities.EmailLog.create({
          policy_record_id: recordData?.id || event?.entity_id || '',
          status: 'skipped',
          skip_reason: reason,
          company_name: recordData?.company_name || '',
          branch_name: recordData?.branch_name || '',
          policy_type_name: recordData?.policy_type_name || '',
          sigortali: ed.adi_soyadi || ed.sigortali_adi || '',
          brut_prim: typeof ed['brüt_prim'] === 'number' ? ed['brüt_prim'] : null,
          para_birimi: ed.para_birimi || 'TRY',
          file_name: recordData?.file_name || '',
        });
      } catch (e) { console.error('EmailLog skip error:', e.message); }
    };

    if (!data) {
      return Response.json({ skipped: true, reason: 'no data' });
    }

    // Sadece completed olan kayıtları işle
    if (data.extraction_status !== 'completed') {
      return Response.json({ skipped: true, reason: 'not completed' });
    }

    // Zeyil hariç
    if (data.document_type === 'Zeyil') {
      await logSkip('Zeyil belgesi', data);
      return Response.json({ skipped: true, reason: 'zeyil excluded' });
    }

    // Trafik ve DASK hariç
    const typeName = String(data.policy_type_name || '').toLocaleLowerCase('tr-TR');
    if (typeName.includes('trafik') || typeName.includes('karayolları') || typeName.includes('zorunlu mali') || typeName.includes('yeşil kart')) {
      await logSkip('Trafik poliçesi', data);
      return Response.json({ skipped: true, reason: 'trafik excluded' });
    }
    if (typeName.includes('dask') || typeName.includes('doğal afet')) {
      await logSkip('DASK poliçesi', data);
      return Response.json({ skipped: true, reason: 'dask excluded' });
    }

    // Email adresini ayarlardan oku
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'policy_notification_email' });
    if (!settings || settings.length === 0 || !settings[0].value) {
      await logSkip('Email adresi yapılandırılmamış', data);
      return Response.json({ skipped: true, reason: 'no email configured' });
    }
    const toEmail = settings[0].value.trim();
    if (!toEmail) {
      await logSkip('Email adresi boş', data);
      return Response.json({ skipped: true, reason: 'empty email' });
    }

    // Extracted data'dan bilgileri çıkar
    const ed = data.extracted_data || {};
    
    const companyName = data.company_name || '-';
    const branchName = data.branch_name || '-';
    const policyTypeName = data.policy_type_name || '-';
    const fileName = data.file_name || '-';
    
    const policeNo = ed.police_no || ed['poli̇çe_no'] || ed.policeno || '-';
    const sigortali = ed.adi_soyadi || ed.sigortali_adi || ed.ad_soyad || '-';
    const tanzimTarihi = ed.tanzim_tarihi || ed['düzenleme_tarihi'] || ed.duzenleme_tarihi || '-';
    const baslangicTarihi = ed.baslangic_tarihi || ed['başlangıç_tarihi'] || ed['başlangiç_tari̇hi̇_'] || '-';
    const brutPrim = ed['brüt_prim'] != null ? ed['brüt_prim'] : '-';
    const paraBirimi = ed.para_birimi || 'TRY';
    const plaka = ed.plaka || ed.arac_plaka || '';
    
    // Muafiyet, özel şartlar, teminatlar
    const muafiyet = ed.muafiyet || ed['muafi̇yet'] || ed.muafiyetler || '-';
    const ozelSartlar = ed.ozel_sartlar || ed['özel_şartlar'] || ed['özel_sartlar'] || ed.ozel_kosullar || '-';
    const teminatlar = ed.teminatlar || ed.teminat || ed.teminat_bilgileri || '-';
    const description = ed.description || ed.aciklama || '';

    // HTML email oluştur
    // PDF'ten çıkan değerler kullanıcı denetiminde olduğundan HTML'e yazılmadan önce kaçışlanır
    const esc = (v) => String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const subject = `Yeni Poliçe: ${companyName} - ${policyTypeName} - ${sigortali}`;
    
    const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: #1e40af; color: white; padding: 16px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 18px;">📋 Yeni Poliçe Bildirimi</h2>
        </div>
        <div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
          
          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Temel Bilgiler</h3>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <tr><td style="padding: 6px 0; color: #64748b; width: 140px;">Şirket:</td><td style="padding: 6px 0; font-weight: 600;">${esc(companyName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Şube:</td><td style="padding: 6px 0;">${esc(branchName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Poliçe Türü:</td><td style="padding: 6px 0; font-weight: 600;">${esc(policyTypeName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Poliçe No:</td><td style="padding: 6px 0;">${esc(policeNo)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Sigortalı:</td><td style="padding: 6px 0; font-weight: 600;">${esc(sigortali)}</td></tr>
            ${plaka ? `<tr><td style="padding: 6px 0; color: #64748b;">Plaka:</td><td style="padding: 6px 0;">${esc(plaka)}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #64748b;">Tanzim Tarihi:</td><td style="padding: 6px 0;">${esc(tanzimTarihi)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Başlangıç Tarihi:</td><td style="padding: 6px 0;">${esc(baslangicTarihi)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Brüt Prim:</td><td style="padding: 6px 0; font-weight: 700; color: #1e40af; font-size: 16px;">${esc(brutPrim)} ${esc(paraBirimi)}</td></tr>
          </table>

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Muafiyet</h3>
          <p style="color: #334155; line-height: 1.6; white-space: pre-wrap;">${esc(muafiyet)}</p>

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Özel Şartlar</h3>
          <p style="color: #334155; line-height: 1.6; white-space: pre-wrap;">${esc(ozelSartlar)}</p>

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Teminatlar</h3>
          <p style="color: #334155; line-height: 1.6; white-space: pre-wrap;">${esc(typeof teminatlar === 'object' ? JSON.stringify(teminatlar, null, 2) : teminatlar)}</p>

          ${description ? `
          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Açıklama</h3>
          <p style="color: #334155; line-height: 1.6; white-space: pre-wrap;">${esc(description)}</p>
          ` : ''}

          <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 12px;">
            Dosya: ${esc(fileName)}
          </div>
        </div>
      </div>
    `;

    await base44.asServiceRole.integrations.Core.SendEmail({
      to: toEmail,
      subject: subject,
      body: htmlBody,
      from_name: 'Poliçe Bildirimi'
    });

    // Başarılı gönderim logu
    try {
      await base44.asServiceRole.entities.EmailLog.create({
        policy_record_id: event?.entity_id || '',
        to_email: toEmail,
        subject: subject,
        status: 'sent',
        company_name: companyName,
        branch_name: branchName,
        policy_type_name: policyTypeName,
        sigortali: sigortali,
        brut_prim: typeof brutPrim === 'number' ? brutPrim : null,
        para_birimi: paraBirimi,
        file_name: fileName,
      });
    } catch (logErr) { console.error('EmailLog sent error:', logErr.message); }

    return Response.json({ success: true, sent_to: toEmail });
  } catch (error) {
    console.error('Policy notification error:', error);
    // Hata logu
    try {
      await base44.asServiceRole.entities.EmailLog.create({
        policy_record_id: body?.event?.entity_id || '',
        status: 'failed',
        skip_reason: error.message,
        company_name: body?.data?.company_name || '',
        policy_type_name: body?.data?.policy_type_name || '',
        file_name: body?.data?.file_name || '',
      });
    } catch (logErr) { console.error('EmailLog fail error:', logErr.message); }
    return Response.json({ error: error.message }, { status: 500 });
  }
});