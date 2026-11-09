import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// PDF'den çıkarılan / YZ tarafından üretilen değerler mail HTML'ine yazılmadan
// önce kaçırılır (HTML enjeksiyonu koruması).
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Kayıtlı kullanıcının emailine gönder (platform dışı emaillere gönderilemez)
    const toEmail = user.email;

    // "sent" statüsündeki tüm EmailLog kayıtlarını getir
    const sentLogs = await base44.asServiceRole.entities.EmailLog.filter({ status: 'sent' }, '-created_date', 200);

    if (sentLogs.length === 0) {
      return Response.json({ error: 'Gönderilmiş mail kaydı bulunamadı' }, { status: 400 });
    }

    // İlgili PolicyRecord'ları çek (detaylı bilgiler için)
    const policyIds = sentLogs.map(l => l.policy_record_id).filter(Boolean);
    let policyMap = {};
    if (policyIds.length > 0) {
      const allRecords = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 500);
      allRecords.forEach(r => { policyMap[r.id] = r; });
    }

    // Rows oluştur
    const now = new Date();
    const dateStr = now.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
    
    let toplamPrim = 0;
    const rows = sentLogs.map((log, i) => {
      const policyRecord = policyMap[log.policy_record_id];
      const ed = policyRecord?.extracted_data || {};
      
      const brutPrim = log.brut_prim || 0;
      const paraBirimi = log.para_birimi || 'TRY';
      const kur = (typeof ed['kur'] === 'number' && ed['kur'] > 0) ? ed['kur'] : 1;
      toplamPrim += brutPrim * kur;

      return {
        company: log.company_name || '-',
        branch: log.branch_name || '-',
        type: log.policy_type_name || '-',
        sigortali: log.sigortali || '-',
        policeNo: ed.police_no || ed['poli̇çe_no'] || ed.policeno || '-',
        brutPrim: new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(brutPrim),
        paraBirimi,
        muafiyet: ed.muafiyet || ed['muafi̇yet'] || ed.muafiyetler || '-',
        ozelSartlar: ed.ozel_sartlar || ed['özel_şartlar'] || ed['özel_sartlar'] || '-',
        teminatlar: ed.teminatlar || ed.teminat || ed.teminat_bilgileri || '-',
        fileName: log.file_name || '-',
      };
    });

    const formattedTotal = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(toplamPrim);

    // AI ile dikkat edilmesi gereken durumları analiz et
    let attentionHtml = '';
    try {
      const summaryData = rows.map((r, i) => ({
        no: i + 1,
        sirket: r.company,
        sube: r.branch,
        tur: r.type,
        sigortali: r.sigortali,
        brutPrim: r.brutPrim + ' ' + r.paraBirimi,
        muafiyet: r.muafiyet,
        ozelSartlar: r.ozelSartlar,
        teminatlar: typeof r.teminatlar === 'object' ? JSON.stringify(r.teminatlar) : r.teminatlar,
      }));

      const aiResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `Sen bir sigorta uzmanısın. Aşağıdaki poliçe listesini analiz et ve her şube bazında dikkat edilmesi gereken önemli durumları belirle.

Dikkat etmen gerekenler:
- Yüksek muafiyet oranları veya tutarları
- Özel şartlarda risk oluşturabilecek maddeler
- Teminat eksiklikleri veya kısıtlamaları
- Normalden çok yüksek veya düşük prim tutarları
- Aynı şubede benzer poliçe yoğunluğu
- Aynı sigortalıya birden fazla poliçe durumu
- Mükerrer poliçe ihtimali

Poliçe verileri:
${JSON.stringify(summaryData, null, 2)}

SADECE dikkat edilmesi gereken durumları yaz. Her madde için hangi şube ve poliçe olduğunu belirt. Kısa ve öz yaz, madde madde listele. Türkçe yaz.`,
        response_json_schema: {
          type: "object",
          properties: {
            dikkat_maddeleri: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  sube: { type: "string" },
                  police_bilgi: { type: "string" },
                  uyari: { type: "string" },
                  onem: { type: "string", enum: ["yuksek", "orta", "dusuk"] }
                }
              }
            },
            genel_ozet: { type: "string" }
          }
        }
      });

      const items = aiResult?.dikkat_maddeleri || [];
      const genelOzet = aiResult?.genel_ozet || '';

      if (items.length > 0 || genelOzet) {
        const onemColors = { yuksek: '#dc2626', orta: '#d97706', dusuk: '#2563eb' };
        const onemLabels = { yuksek: '⚠️ Yüksek', orta: '⚡ Orta', dusuk: 'ℹ️ Düşük' };

        const itemsHtml = items.map(item => `
          <tr>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px; font-weight: 600;">${esc(item.sube || '-')}</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px;">${esc(item.police_bilgi || '-')}</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px;">${esc(item.uyari || '-')}</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px; text-align: center;">
              <span style="color: ${onemColors[item.onem] || '#64748b'}; font-weight: 600;">${esc(onemLabels[item.onem] || item.onem)}</span>
            </td>
          </tr>
        `).join('');

        attentionHtml = `
          <div style="margin-bottom: 24px; border: 2px solid #fbbf24; border-radius: 8px; overflow: hidden;">
            <div style="background: #fffbeb; padding: 14px 20px; border-bottom: 1px solid #fbbf24;">
              <h3 style="margin: 0; color: #92400e; font-size: 16px;">🔍 Dikkat Edilmesi Gerekenler</h3>
              ${genelOzet ? `<p style="margin: 6px 0 0 0; color: #78716c; font-size: 13px;">${esc(genelOzet)}</p>` : ''}
            </div>
            ${items.length > 0 ? `
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background: #fef3c7;">
                  <th style="padding: 8px 12px; text-align: left; font-size: 11px; color: #92400e;">Şube</th>
                  <th style="padding: 8px 12px; text-align: left; font-size: 11px; color: #92400e;">Poliçe</th>
                  <th style="padding: 8px 12px; text-align: left; font-size: 11px; color: #92400e;">Uyarı</th>
                  <th style="padding: 8px 12px; text-align: center; font-size: 11px; color: #92400e;">Önem</th>
                </tr>
              </thead>
              <tbody>${itemsHtml}</tbody>
            </table>
            ` : ''}
          </div>
        `;
      }
    } catch (aiErr) {
      console.error('AI analysis error:', aiErr.message);
    }

    // Şube bazlı gruplama
    const branchGroups = {};
    rows.forEach((r, i) => {
      const branch = r.branch || 'Tanımsız';
      if (!branchGroups[branch]) branchGroups[branch] = [];
      branchGroups[branch].push({ row: r, log: sentLogs[i], index: i });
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
        return sum + (item.log?.brut_prim || 0);
      }, 0);
      const formattedBranchPrim = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(branchPrim);

      const policyCards = items.map((item) => {
        const policyRecord = policyMap[item.log?.policy_record_id];
        const ed = policyRecord?.extracted_data || {};
        const detailRows = [];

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

    const subject = `Poliçe Özet Raporu - ${dateStr} (${sentLogs.length} poliçe, ${formattedTotal} ₺)`;

    const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto;">
        <div style="background: #1e40af; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 20px;">📋 Poliçe Özet Raporu</h2>
          <p style="margin: 6px 0 0 0; opacity: 0.9; font-size: 14px;">${dateStr} - ${sentLogs.length} adet poliçe</p>
        </div>
        
        <div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
          
          <div style="display: flex; gap: 16px; margin-bottom: 24px;">
            <div style="flex: 1; background: #eff6ff; padding: 16px; border-radius: 8px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">Toplam Poliçe</p>
              <p style="margin: 4px 0 0 0; font-size: 28px; font-weight: 800; color: #1e40af;">${sentLogs.length}</p>
            </div>
            <div style="flex: 1; background: #f0fdf4; padding: 16px; border-radius: 8px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">Toplam Prim (TRY)</p>
              <p style="margin: 4px 0 0 0; font-size: 28px; font-weight: 800; color: #16a34a;">${formattedTotal} ₺</p>
            </div>
          </div>

          ${attentionHtml}

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Detaylı Bilgiler</h3>
          ${detailSections}

          <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 11px;">
            Bu mail test amaçlı gönderilmiştir. Mevcut ${sentLogs.length} gönderilmiş mail kaydının özetini içerir.
          </div>
        </div>
      </div>
    `;

    await base44.asServiceRole.integrations.Core.SendEmail({
      to: toEmail,
      subject,
      body: htmlBody,
      from_name: 'Poliçe Özet Bildirimi'
    });

    return Response.json({ 
      success: true, 
      sent_to: toEmail, 
      policy_count: sentLogs.length,
      total_prim: formattedTotal
    });

  } catch (error) {
    console.error('Test summary error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});