import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// PDF'den çıkarılan / kullanıcı düzenlemesinden gelen değerler mail HTML'ine
// yazılmadan önce kaçırılır (HTML enjeksiyonu koruması).
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Email adresini ayarlardan oku
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'policy_notification_email' });
    if (!settings || settings.length === 0 || !settings[0].value?.trim()) {
      return Response.json({ skipped: true, reason: 'Email adresi yapılandırılmamış' });
    }
    const toEmail = settings[0].value.trim();

    // Son 24 saatteki completed poliçeleri getir
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 200);
    
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const recentCompleted = allRecords.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      const updatedDate = new Date(r.updated_date);
      return updatedDate >= yesterday;
    });

    if (recentCompleted.length === 0) {
      return Response.json({ skipped: true, reason: 'Son 24 saatte tamamlanan poliçe yok' });
    }

    // Trafik, DASK ve Zeyil hariç olanları ayır
    const emailWorthy = [];
    const skippedItems = [];

    for (const r of recentCompleted) {
      const typeName = String(r.policy_type_name || '').toLocaleLowerCase('tr-TR');
      
      if (r.document_type === 'Zeyil') {
        skippedItems.push({ record: r, reason: 'Zeyil' });
      } else if (typeName.includes('trafik') || typeName.includes('karayolları') || typeName.includes('zorunlu mali') || typeName.includes('yeşil kart')) {
        skippedItems.push({ record: r, reason: 'Trafik' });
      } else if (typeName.includes('dask') || typeName.includes('doğal afet')) {
        skippedItems.push({ record: r, reason: 'DASK' });
      } else {
        emailWorthy.push(r);
      }
    }

    if (emailWorthy.length === 0) {
      // Log summary
      await base44.asServiceRole.entities.EmailLog.create({
        status: 'skipped',
        skip_reason: `Günlük özet: ${recentCompleted.length} poliçe var ama hepsi hariç tutulan türde (Trafik/DASK/Zeyil)`,
        to_email: toEmail,
        subject: 'Günlük Özet',
      });
      return Response.json({ skipped: true, reason: 'Tüm poliçeler hariç tutulan türde', total: recentCompleted.length });
    }

    // Toplam prim hesapla
    let toplamPrim = 0;
    const rows = emailWorthy.map(r => {
      const ed = r.extracted_data || {};
      const sigortali = ed.adi_soyadi || ed.sigortali_adi || ed.ad_soyad || '-';
      const policeNo = ed.police_no || ed['poli̇çe_no'] || ed.policeno || '-';
      let brutPrim = 0;
      if (typeof ed['brüt_prim'] === 'number') brutPrim = ed['brüt_prim'];
      else if (typeof ed['brüt_prim'] === 'string') brutPrim = parseFloat(String(ed['brüt_prim']).replace(/,/g, '.')) || 0;
      const paraBirimi = ed.para_birimi || 'TRY';
      const kur = typeof ed['kur'] === 'number' && ed['kur'] > 0 ? ed['kur'] : 1;
      toplamPrim += brutPrim * kur;

      return {
        company: r.company_name || '-',
        branch: r.branch_name || '-',
        type: r.policy_type_name || '-',
        sigortali,
        policeNo,
        brutPrim: new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(brutPrim),
        paraBirimi,
        muafiyet: ed.muafiyet || ed['muafi̇yet'] || ed.muafiyetler || '-',
        ozelSartlar: ed.ozel_sartlar || ed['özel_şartlar'] || ed['özel_sartlar'] || '-',
        teminatlar: ed.teminatlar || ed.teminat || ed.teminat_bilgileri || '-',
      };
    });

    const formattedTotal = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(toplamPrim);
    const dateStr = now.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });

    // AI analizi kapatıldı (kredi tasarrufu)
    const attentionHtml = '';

    // Şube bazlı gruplama
    const branchGroups = {};
    emailWorthy.forEach((r, i) => {
      const branch = r.branch_name || 'Tanımsız';
      if (!branchGroups[branch]) branchGroups[branch] = [];
      branchGroups[branch].push({ record: r, row: rows[i], index: i });
    });

    const skipFields = new Set(['police_zeyil_adi', '_auto_assigned_document_type', 'kur', 'para_birimi', 'zeyil_no', 'zeyil_konusu']);

    const knownLabels = {
      'police_no': 'Poliçe No', 'adi_soyadi': 'Sigortalı', 'sigortali_adi': 'Sigortalı',
      'baslangic_tarihi': 'Başlangıç', 'tanzim_tarihi': 'Tanzim Tarihi',
      'plaka': 'Plaka', 'arac_plaka': 'Araç Plaka',
      'brüt_prim': 'Brüt Prim', 'prim': 'Prim', 'prim_tutarı': 'Prim Tutarı',
      'description': 'Açıklama', 'ad_soyad': 'Sigortalı',
      'muafiyet': 'Muafiyet', 'muafi̇yet': 'Muafiyet', 'muafiyetler': 'Muafiyetler',
      'ozel_sartlar': 'Özel Şartlar', 'özel_şartlar': 'Özel Şartlar', 'özel_sartlar': 'Özel Şartlar',
      'teminatlar': 'Teminatlar', 'teminat': 'Teminat', 'teminat_bilgileri': 'Teminat Bilgileri',
      'policeno': 'Poliçe No', 'poli̇çe_no': 'Poliçe No',
    };

    const detailSections = Object.entries(branchGroups).map(([branch, items]) => {
      const branchPrim = items.reduce((sum, item) => {
        const ed = item.record.extracted_data || {};
        let p = 0;
        if (typeof ed['brüt_prim'] === 'number') p = ed['brüt_prim'];
        else if (typeof ed['brüt_prim'] === 'string') p = parseFloat(String(ed['brüt_prim']).replace(/,/g, '.')) || 0;
        const kur = (typeof ed['kur'] === 'number' && ed['kur'] > 0) ? ed['kur'] : 1;
        return sum + p * kur;
      }, 0);
      const formattedBranchPrim = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(branchPrim);

      const policyCards = items.map((item, idx) => {
        const ed = item.record.extracted_data || {};
        const detailRows = [];

        // Tüm extracted_data alanlarını dinamik göster
        for (const [key, val] of Object.entries(ed)) {
          if (skipFields.has(key)) continue;
          if (val === null || val === undefined || val === 'null' || val === 'undefined' || val === '') continue;
          const label = knownLabels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          const displayVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
          if (displayVal.trim()) {
            detailRows.push(`<tr><td style="color: #64748b; padding: 3px 0; width: 140px; vertical-align: top; font-size: 11px;">${esc(label)}:</td><td style="padding: 3px 0; font-size: 11px;">${esc(displayVal)}</td></tr>`);
          }
        }

        return `
          <div style="margin-bottom: 12px; padding: 12px; background: white; border-radius: 6px; border: 1px solid #e2e8f0;">
            <h5 style="margin: 0 0 6px 0; color: #334155; font-size: 13px; font-weight: 600;">${esc(item.row.company)} — ${esc(item.row.type)}</h5>
            <table style="width: 100%;">${detailRows.join('')}</table>
          </div>
        `;
      }).join('');

      return `
        <div style="margin-bottom: 24px;">
          <div style="background: #1e40af; color: white; padding: 10px 16px; border-radius: 8px 8px 0 0; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 15px; font-weight: 700;">📍 ${esc(branch)}</span>
            <span style="font-size: 13px; opacity: 0.9;">${items.length} poliçe · ${formattedBranchPrim} ₺</span>
          </div>
          <div style="background: #f1f5f9; padding: 12px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
            ${policyCards}
          </div>
        </div>
      `;
    }).join('');

    const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto;">
        <div style="background: #1e40af; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 20px;">📋 Günlük Poliçe Özeti</h2>
          <p style="margin: 6px 0 0 0; opacity: 0.9; font-size: 14px;">${dateStr}</p>
        </div>
        
        <div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
          
          <div style="display: flex; gap: 16px; margin-bottom: 24px;">
            <div style="flex: 1; background: #eff6ff; padding: 16px; border-radius: 8px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">Toplam Poliçe</p>
              <p style="margin: 4px 0 0 0; font-size: 28px; font-weight: 800; color: #1e40af;">${emailWorthy.length}</p>
            </div>
            <div style="flex: 1; background: #f0fdf4; padding: 16px; border-radius: 8px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">Toplam Prim (TRY)</p>
              <p style="margin: 4px 0 0 0; font-size: 28px; font-weight: 800; color: #16a34a;">${formattedTotal} ₺</p>
            </div>
            <div style="flex: 1; background: #fef3c7; padding: 16px; border-radius: 8px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">Hariç Tutulan</p>
              <p style="margin: 4px 0 0 0; font-size: 28px; font-weight: 800; color: #d97706;">${skippedItems.length}</p>
            </div>
          </div>

          ${attentionHtml}

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Detaylı Bilgiler</h3>
          ${detailSections}

          ${skippedItems.length > 0 ? `
          <div style="margin-top: 16px; padding: 12px; background: #fef3c7; border-radius: 8px; font-size: 12px; color: #92400e;">
            <strong>Hariç tutulan ${skippedItems.length} kayıt:</strong> 
            ${skippedItems.map(s => `${esc(s.record.company_name || '-')} (${esc(s.reason)})`).join(', ')}
          </div>
          ` : ''}

          <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 11px;">
            Bu mail günlük otomatik özettir. Son 24 saatteki işlenmiş poliçeleri içerir.
          </div>
        </div>
      </div>
    `;

    const subject = `Günlük Poliçe Özeti - ${dateStr} (${emailWorthy.length} poliçe, ${formattedTotal} ₺)`;

    await base44.asServiceRole.integrations.Core.SendEmail({
      to: toEmail,
      subject,
      body: htmlBody,
      from_name: 'Poliçe Özet Bildirimi'
    });

    // Başarılı log
    await base44.asServiceRole.entities.EmailLog.create({
      to_email: toEmail,
      subject,
      status: 'sent',
      company_name: `${emailWorthy.length} poliçe`,
      branch_name: 'Günlük Özet',
      policy_type_name: 'Günlük Özet',
      sigortali: `${formattedTotal} ₺ toplam prim`,
      file_name: `${recentCompleted.length} toplam, ${skippedItems.length} hariç`,
    });

    return Response.json({ 
      success: true, 
      sent_to: toEmail, 
      policy_count: emailWorthy.length, 
      skipped_count: skippedItems.length,
      total_prim: formattedTotal 
    });

  } catch (error) {
    console.error('Daily summary error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});