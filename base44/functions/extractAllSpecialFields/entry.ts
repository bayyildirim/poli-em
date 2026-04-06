import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { policy_record_id } = await req.json();

    if (!policy_record_id) {
      return Response.json({ error: 'policy_record_id gerekli' }, { status: 400 });
    }

    const records = await base44.asServiceRole.entities.PolicyRecord.filter({ id: policy_record_id }, null, 1);
    if (!records || records.length === 0) {
      return Response.json({ error: 'Poliçe kaydı bulunamadı' }, { status: 404 });
    }

    const record = records[0];
    const fileUrl = record.file_url;

    if (!fileUrl) {
      return Response.json({ error: 'Bu poliçede PDF dosyası yok' }, { status: 400 });
    }

    const existingData = record.extracted_data || {};

    const prompt = `Sen bir sigorta uzmanısın. Bu sigorta poliçesi PDF'ini analiz et ve aşağıdaki 5 bölümü Türkçe olarak döndür.

1. **teminatlar**: Poliçedeki tüm teminat kalemleri, limitleri, tutarları ve kapsamları. Teminat yoksa "Bu poliçede teminat bilgisi bulunmamaktadır." yaz.

2. **muafiyet**: Tüm muafiyet oranları, tutarları, koşulları ve istisnaları. Muafiyet yoksa "Bu poliçede muafiyet bilgisi bulunmamaktadır." yaz.

3. **ozel_sartlar**: Tüm özel şartlar, ek klozlar, kısıtlamalar ve özel koşullar. Yoksa "Bu poliçede özel şart bulunmamaktadır." yaz.

4. **indirimler**: Hasarsızlık indirimi, erken ödeme indirimi, süprim, kampanya indirimi vb. tüm prim ayarlamaları. Her kalem için oran (%) ve tutarı belirt. Yoksa "Bu poliçede indirim/süprim bilgisi bulunmamaktadır." yaz.

5. **suggestions**: Sigortalı/acente için dikkat edilmesi gereken önemli konular, riskler ve öneriler. Her öneri için:
   - title: Kısa başlık
   - description: Neden önemli, ne yapılmalı (mümkünse rakamsal veri kullan)
   - priority: "yüksek", "orta" veya "düşük"
   
   ÖNEMLİ: Prim ve fiyat değerlendirmesi YAPMA. Teminat limitleri, muafiyet oranları gibi somut verilere odaklan.

Mevcut poliçe verileri (bağlam için):
${JSON.stringify(existingData, null, 2)}

JSON formatında döndür.`;

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [fileUrl],
      response_json_schema: {
        type: 'object',
        properties: {
          teminatlar: { type: 'string', description: 'Teminat bilgileri metni' },
          muafiyet: { type: 'string', description: 'Muafiyet bilgileri metni' },
          ozel_sartlar: { type: 'string', description: 'Özel şartlar metni' },
          indirimler: { type: 'string', description: 'İndirim/süprim bilgileri metni' },
          suggestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                priority: { type: 'string', enum: ['yüksek', 'orta', 'düşük'] }
              }
            }
          }
        }
      }
    });

    if (!result) {
      return Response.json({ error: 'LLM yanıt vermedi' }, { status: 500 });
    }

    // Extracted_data'ya kaydet
    const updatedData = { ...existingData };
    
    if (result.teminatlar) updatedData.teminatlar = result.teminatlar;
    if (result.muafiyet) updatedData.muafiyet = result.muafiyet;
    if (result.ozel_sartlar) updatedData['özel_şartlar'] = result.ozel_sartlar;
    if (result.indirimler) updatedData.indirimler = result.indirimler;
    if (result.suggestions) updatedData._suggestions = result.suggestions;

    await base44.asServiceRole.entities.PolicyRecord.update(record.id, { extracted_data: updatedData });

    return Response.json({
      success: true,
      teminatlar: result.teminatlar || null,
      muafiyet: result.muafiyet || null,
      ozel_sartlar: result.ozel_sartlar || null,
      indirimler: result.indirimler || null,
      suggestions: result.suggestions || []
    });

  } catch (error) {
    console.error('extractAllSpecialFields error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});