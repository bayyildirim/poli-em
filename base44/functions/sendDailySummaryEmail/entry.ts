import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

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
        prompt: `Sen bir sigorta uzmanısın. Aşağıdaki günlük poliçe listesini analiz et ve her şube bazında dikkat edilmesi gereken önemli durumları belirle.

Dikkat etmen gerekenler:
- Yüksek muafiyet oranları veya tutarları
- Özel şartlarda risk oluşturabilecek maddeler
- Teminat eksiklikleri veya kısıtlamaları
- Normalden çok yüksek veya düşük prim tutarları
- Aynı şubede benzer poliçe yoğunluğu

Poliçe verileri:
${JSON.stringify(summaryData, null, 2)}

SADECE dikkat edilmesi gereken durumları yaz. Her madde için hangi şube ve poliçe olduğunu belirt. Eğer dikkat edilecek önemli bir durum yoksa "Dikkat edilmesi gereken özel bir durum tespit edilmedi." yaz.

Kısa ve öz yaz, madde madde listele. Türkçe yaz.`,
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
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px; font-weight: 600;">${item.sube || '-'}</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px;">${item.police_bilgi || '-'}</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px;">${item.uyari || '-'}</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px; text-align: center;">
              <span style="color: ${onemColors[item.onem] || '#64748b'}; font-weight: 600;">${onemLabels[item.onem] || item.onem}</span>
            </td>
          </tr>
        `).join('');

        attentionHtml = `
          <div style="margin-bottom: 24px; border: 2px solid #fbbf24; border-radius: 8px; overflow: hidden;">
            <div style="background: #fffbeb; padding: 14px 20px; border-bottom: 1px solid #fbbf24;">
              <h3 style="margin: 0; color: #92400e; font-size: 16px;">🔍 Dikkat Edilmesi Gerekenler</h3>
              ${genelOzet ? `<p style="margin: 6px 0 0 0; color: #78716c; font-size: 13px;">${genelOzet}</p>` : ''}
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
              <tbody>
                ${itemsHtml}
              </tbody>
            </table>
            ` : ''}
          </div>
        `;
      }
    } catch (aiErr) {
      console.error('AI analysis error:', aiErr.message);
      // AI hatası olursa mail yine gönderilsin, sadece bu bölüm atlanır
    }

    // HTML oluştur
    const policyRows = rows.map((r, i) => `
      <tr style="background: ${i % 2 === 0 ? '#f8fafc' : '#ffffff'};">
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">${i + 1}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 600;">${r.company}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">${r.branch}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">${r.type}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">${r.sigortali}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">${r.policeNo}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 700; color: #1e40af; text-align: right;">${r.brutPrim} ${r.paraBirimi}</td>
      </tr>
    `).join('');

    // Detaylı bilgiler (muafiyet, özel şartlar, teminatlar)
    const detailSections = rows.map((r, i) => `
      <div style="margin-bottom: 20px; padding: 16px; background: #f8fafc; border-radius: 8px; border-left: 4px solid #1e40af;">
        <h4 style="margin: 0 0 8px 0; color: #1e40af; font-size: 14px;">${i + 1}. ${r.company} - ${r.type} - ${r.sigortali}</h4>
        <table style="width: 100%; font-size: 12px;">
          <tr><td style="color: #64748b; padding: 3px 0; width: 120px;">Muafiyet:</td><td style="padding: 3px 0;">${r.muafiyet}</td></tr>
          <tr><td style="color: #64748b; padding: 3px 0;">Özel Şartlar:</td><td style="padding: 3px 0;">${r.ozelSartlar}</td></tr>
          <tr><td style="color: #64748b; padding: 3px 0;">Teminatlar:</td><td style="padding: 3px 0;">${typeof r.teminatlar === 'object' ? JSON.stringify(r.teminatlar, null, 2) : r.teminatlar}</td></tr>
        </table>
      </div>
    `).join('');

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

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Poliçe Listesi</h3>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
            <thead>
              <tr style="background: #1e40af; color: white;">
                <th style="padding: 10px 12px; text-align: left; font-size: 12px;">#</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px;">Şirket</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px;">Şube</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px;">Tür</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px;">Sigortalı</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px;">Poliçe No</th>
                <th style="padding: 10px 12px; text-align: right; font-size: 12px;">Brüt Prim</th>
              </tr>
            </thead>
            <tbody>
              ${policyRows}
            </tbody>
          </table>

          <h3 style="color: #1e40af; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">Detaylı Bilgiler</h3>
          ${detailSections}

          ${skippedItems.length > 0 ? `
          <div style="margin-top: 16px; padding: 12px; background: #fef3c7; border-radius: 8px; font-size: 12px; color: #92400e;">
            <strong>Hariç tutulan ${skippedItems.length} kayıt:</strong> 
            ${skippedItems.map(s => `${s.record.company_name || '-'} (${s.reason})`).join(', ')}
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