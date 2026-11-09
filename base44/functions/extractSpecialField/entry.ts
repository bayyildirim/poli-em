import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { policy_record_id, field_type } = await req.json();

    if (!policy_record_id || !field_type) {
      return Response.json({ error: 'policy_record_id ve field_type gerekli' }, { status: 400 });
    }

    const validTypes = ['muafiyet', 'ozel_sartlar', 'teminatlar', 'indirimler'];
    if (!validTypes.includes(field_type)) {
      return Response.json({ error: 'Geçersiz field_type' }, { status: 400 });
    }

    // Poliçe kaydını getir
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({ id: policy_record_id }, null, 1);
    if (!records || records.length === 0) {
      return Response.json({ error: 'Poliçe kaydı bulunamadı' }, { status: 404 });
    }

    const record = records[0];
    const uBranch = user.branch_id || user.data?.branch_id;
    const uExtra = user.extra_branch_ids || user.data?.extra_branch_ids || [];
    // branch_id boş kayıtlar da erişime kapalıdır: admin olmayan kullanıcı yalnızca kendi şubesinin kaydını işler.
    const canAccessRecord = record.branch_id && (record.branch_id === uBranch || uExtra.includes(record.branch_id));
    if (user.role !== 'admin' && !canAccessRecord) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const fileUrl = record.file_url;

    if (!fileUrl) {
      return Response.json({ error: 'Bu poliçede PDF dosyası yok' }, { status: 400 });
    }

    // AI prompts per field type
    const prompts = {
      muafiyet: `Bu sigorta poliçesi PDF'inden MUAFİYET (deductible/franchise) bilgilerini çıkar. 
Muafiyet oranları, tutarları, koşulları ve istisnaları dahil tüm muafiyet detaylarını eksiksiz yaz.
Eğer muafiyet bilgisi yoksa "Bu poliçede muafiyet bilgisi bulunmamaktadır." yaz.
Türkçe yaz, madde madde listele.`,

      ozel_sartlar: `Bu sigorta poliçesi PDF'inden ÖZEL ŞARTLAR (special conditions/clauses) bilgilerini çıkar.
Tüm özel şartları, ek klozları, kısıtlamaları ve özel koşulları eksiksiz yaz.
Eğer özel şart yoksa "Bu poliçede özel şart bulunmamaktadır." yaz.
Türkçe yaz, madde madde listele.`,

      teminatlar: `Bu sigorta poliçesi PDF'inden TEMİNAT (coverage/guarantee) bilgilerini çıkar.
Teminat kalemleri, limitleri, tutarları ve kapsamları dahil tüm teminat detaylarını eksiksiz yaz.
Eğer teminat bilgisi yoksa "Bu poliçede teminat bilgisi bulunmamaktadır." yaz.
Türkçe yaz, tablo veya madde şeklinde listele.`,

      indirimler: `Bu sigorta poliçesi PDF'inden İNDİRİM, SÜRPRİM ve PRİM AYARLAMA bilgilerini çıkar.
Hasarsızlık indirimi, erken ödeme indirimi, meslek/yaş/cinsiyet indirimi, paket indirimi, kampanya indirimi, süpermarket indirimi, süprim uygulamaları ve benzeri tüm prim ayarlamalarını eksiksiz yaz.
Her bir indirim/süprim kalemi için oranını (%), tutarını ve koşulunu belirt.
Eğer indirim veya süprim bilgisi yoksa "Bu poliçede indirim/süprim bilgisi bulunmamaktadır." yaz.
Türkçe yaz, madde madde listele.`
    };

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: prompts[field_type],
      file_urls: [fileUrl],
      response_json_schema: {
        type: "object",
        properties: {
          data: { type: "string", description: "Çıkarılan veri metni" },
          found: { type: "boolean", description: "Veri bulundu mu" }
        }
      }
    });

    const extractedText = result?.data || '';
    const found = result?.found !== false;

    // Extracted_data'ya kaydet
    if (found && extractedText) {
      const fieldKeyMap = { ozel_sartlar: 'özel_şartlar' };
      const fieldKey = fieldKeyMap[field_type] || field_type;
      const updatedData = { ...(record.extracted_data || {}), [fieldKey]: extractedText };
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, { extracted_data: updatedData });
    }

    return Response.json({ 
      success: true, 
      found, 
      data: extractedText,
      field_type 
    });

  } catch (error) {
    console.error('Extract special field error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});