import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Body'yi tek seferde oku (req.json iki kez çağrılamaz)
    let body = {};
    try { body = await req.json(); } catch (_) {}
    const { policy_record_id, force } = body;
    const forceRegenerate = force === true;

    if (!policy_record_id) {
      return Response.json({ error: 'policy_record_id gerekli' }, { status: 400 });
    }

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

    const existingData = record.extracted_data || {};

    // "null" string'i veya boş string truthy sayılmasın
    const isFilled = (v) => v != null && v !== '' && String(v).trim().toLowerCase() !== 'null';

    // Check which special fields already exist from extractPdfData
    // force=true ise mevcut alanları yokmuş gibi davran → LLM hepsini yeniden üretir
    const hasTeminat = !forceRegenerate && (isFilled(existingData.teminatlar) || isFilled(existingData.teminat) || isFilled(existingData.teminat_bilgileri));
    const hasMuafiyet = !forceRegenerate && (isFilled(existingData.muafiyet) || isFilled(existingData['muafi̇yet']) || isFilled(existingData.muafiyetler));
    const hasOzelSart = !forceRegenerate && (isFilled(existingData.ozel_sartlar) || isFilled(existingData['özel_şartlar']) || isFilled(existingData['özel_sartlar']));
    const hasIndirim = !forceRegenerate && isFilled(existingData.indirimler);
    const hasSuggestions = !forceRegenerate && Array.isArray(existingData._suggestions) && existingData._suggestions.length > 0;

    const allFieldsExist = hasTeminat && hasMuafiyet && hasOzelSart && hasIndirim;

    // 🛡️ FAST-SKIP (LLM'siz): Tüm özel alanlar + öneriler zaten varsa LLM çağırma.
    if (!forceRegenerate && allFieldsExist && hasSuggestions) {
      console.log('[extractAllSpecialFields FAST-SKIP] Tüm alanlar + öneriler mevcut, LLM atlandı');
      return Response.json({
        success: true,
        skipped: true,
        teminatlar: existingData.teminatlar || existingData.teminat || existingData.teminat_bilgileri,
        muafiyet: existingData.muafiyet || existingData['muafi̇yet'] || existingData.muafiyetler,
        ozel_sartlar: existingData['özel_şartlar'] || existingData.ozel_sartlar || existingData['özel_sartlar'],
        indirimler: existingData.indirimler,
        suggestions: existingData._suggestions,
        skipped_fields: 'all (cached)'
      });
    }

    // Build prompt for missing fields + suggestions
    const missingParts = [];
    const schemaProperties = {};

    const FORMAT_RULE = 'ÇOK ÖNEMLİ FORMAT KURALI: Her bir madde/şart/koşul AYRI BİR SATIRDA olmalı. Birden fazla konu varsa HER BİRİNİ AYRI SATIRA yaz (satır sonunda \\n kullan). Uzun paragraflar yazma, kısa ve net maddeler halinde yaz. Her madde "- " ile başlasın.';

    if (!hasTeminat) {
      missingParts.push('1. **teminatlar**: Poliçedeki TÜM teminat kalemlerini AYRI AYRI listele. Her teminat için: ad, limit/tutar, kapsam. Her teminat ayrı satırda olmalı. Teminat yoksa "Bu poliçede teminat bilgisi bulunmamaktadır." yaz.');
      schemaProperties.teminatlar = { type: 'string', description: 'Teminat bilgileri — her madde ayrı satırda' };
    }
    if (!hasMuafiyet) {
      missingParts.push('2. **muafiyet**: TÜM muafiyet oranlarını, tutarlarını, koşullarını ve istisnalarını AYRI AYRI listele. Her bir muafiyet koşulu/istisnası ayrı satırda olmalı. Muafiyet yoksa "Bu poliçede muafiyet bilgisi bulunmamaktadır." yaz.');
      schemaProperties.muafiyet = { type: 'string', description: 'Muafiyet bilgileri — her madde ayrı satırda' };
    }
    if (!hasOzelSart) {
      missingParts.push(`3. **ozel_sartlar**: PDF'in TAMAMINI (özellikle "Özel Şartlar", "Klozlar", "Ek Şartlar", "Genel Şartlar Eki", "Notlar", "Açıklamalar", "Sözleşme Hükümleri" başlıklı tüm bölümleri ve poliçe arka sayfalarını) dikkatle tara. TÜM özel şartları, ek klozları, kısıtlamaları ve özel koşulları AYRI AYRI listele.

⚠️ AŞAĞIDAKİ KONULARI HER BELGEDE MUTLAKA ARA — PDF'te varsa ÇIKAR, yoksa o maddeyi atla:

[A] SÜRÜCÜ KISITLARI:
- Sürücü yaş alt/üst sınırı (örn: "25 yaş altı sürücüler teminat dışıdır")
- Ehliyet süresi şartı (örn: "2 yıldan az ehliyetli sürücü hariç")
- Sürücünün sigortalıya bağlı olma şartı (akraba/eş/personel/aile bireyi gibi)
- İsim belirlenmiş sürücü (named driver) hükümleri

[B] ARAÇ KULLANIM / RUHSAT KISITLARI:
- Ticari/şahsi kullanım ayrımı
- Ruhsat sahibinin sigortalı ile aynı olma şartı (özellikle TÜZEL KİŞİLİK / şirket araçları için — "Ruhsat şirket adına olmalıdır", "sadece şirket personeli kullanabilir" gibi ifadeler)
- Rent-a-car / kiralık kullanım yasağı
- Araç tipi / motor / yakıt kısıtları (LPG ruhsat şartı vb.)

[C] HASAR / EKSPER ŞARTLARI:
- Hasar bildirim süresi (24 saat / 5 gün vb.)
- Anlaşmalı servis dışı onarımda muafiyet/red durumu
- Eksper ataması, çekici hizmeti şartları

[D] DİĞER:
- Coğrafi sınırlar (yurt içi/dışı)
- Aksesuar/ek donanım limitleri
- Beyanın doğruluğuna bağlı geçerlilik / yanıltıcı beyan halinde fesih
- Prim ödeme vadesi ve gecikme halinde fesih
- İptal / feshe ilişkin özel hükümler

[E] EK TEMİNAT / HİZMET KOŞULLARI (Her teminatın limit, gün, kullanım sayısı ve kısıtlarını da belirt):
- Asistans hizmetleri (yol yardım, çekici, konaklama, ulaşım, ikame araç organizasyonu) — kapsamı, kullanım sayısı ve coğrafi limit
- İkame araç teminatı — gün sayısı, segment/sınıf, kullanım koşulları, hangi hasarlarda devreye girer (çalınma/pert/kısmi hasar)
- Anahtar kaybı / anahtar değişimi teminatı — limit tutarı, kilit/immobilizer değişim kapsamı
- İhtiyari Mali Mesuliyet (İMM) — maddi/bedeni limitler, manevi tazminat dahil mi, kişi başı/kaza başı ayrımı
- Ferdi Kaza (sürücü/yolcu) — vefat, sürekli sakatlık, tedavi limitleri ve kişi başı tutarlar
- Hukuksal Koruma — limit ve kapsam (araç/sürücü ayrı mı)
- Mini hasar / cam / mini onarım teminatı — yıllık kullanım hakkı sayısı, muafiyet uygulaması
- Yedek parça / orijinal parça kullanım şartı (eskime payı, OEM/eşdeğer)

Bunların DIŞINDA poliçede geçen TÜM özel şartları da ekle. Her şart AYRI BİR SATIRDA olmalı, paragraf halinde yazma. Hiçbir özel şart bulunmazsa "Bu poliçede özel şart bulunmamaktadır." yaz.`);
      schemaProperties.ozel_sartlar = { type: 'string', description: 'Özel şartlar — her madde ayrı satırda' };
    }
    if (!hasIndirim) {
      missingParts.push('4. **indirimler**: Hasarsızlık indirimi, erken ödeme indirimi, süprim, kampanya indirimi vb. tüm prim ayarlamalarını AYRI AYRI listele. Her kalem için oran (%) ve tutarı belirt, her biri ayrı satırda. Yoksa "Bu poliçede indirim/süprim bilgisi bulunmamaktadır." yaz.');
      schemaProperties.indirimler = { type: 'string', description: 'İndirim/süprim bilgileri — her madde ayrı satırda' };
    }
    if (missingParts.length > 0) {
      missingParts.push(FORMAT_RULE);
    }

    // Always generate suggestions
    schemaProperties.suggestions = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['yüksek', 'orta', 'düşük'] }
        }
      }
    };

    const suggestionsPromptPart = `
**suggestions**: Sigortalı/acente için dikkat edilmesi gereken önemli konular, riskler ve öneriler. Her öneri için:
- title: Kısa başlık
- description: Neden önemli, ne yapılmalı (mümkünse rakamsal veri kullan)
- priority: "yüksek", "orta" veya "düşük"

ÖNEMLİ: Prim ve fiyat değerlendirmesi YAPMA. Teminat limitleri, muafiyet oranları gibi somut verilere odaklan.`;

    let prompt;
    if (allFieldsExist) {
      // All special fields already extracted — only generate suggestions based on existing data (NO PDF needed)
      prompt = `Sen bir sigorta uzmanısın. Aşağıdaki sigorta poliçesi verilerini analiz et ve öneriler üret.

${suggestionsPromptPart}

Mevcut poliçe verileri:
${JSON.stringify(existingData, null, 2)}

JSON formatında döndür.`;
      
      console.log('[extractAllSpecialFields] Tüm özel alanlar mevcut — sadece suggestions üretiliyor (PDF gönderilmeden)');
    } else {
      prompt = `Sen bir sigorta uzmanısın. Bu sigorta poliçesi PDF'ini analiz et ve aşağıdaki bölümleri Türkçe olarak döndür.

${missingParts.join('\n\n')}

${suggestionsPromptPart}

Mevcut poliçe verileri (bağlam için):
${JSON.stringify(existingData, null, 2)}

JSON formatında döndür.`;
      
      console.log('[extractAllSpecialFields] Eksik alanlar:', missingParts.length, '- PDF ile LLM çağrısı yapılıyor');
    }

    const llmParams = {
      prompt,
      response_json_schema: {
        type: 'object',
        properties: schemaProperties
      }
    };

    // Only send PDF if we need to extract missing fields
    if (!allFieldsExist) {
      llmParams.file_urls = [fileUrl];
    }

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM(llmParams);

    if (!result) {
      return Response.json({ error: 'LLM yanıt vermedi' }, { status: 500 });
    }

    // Update extracted_data
    const updatedData = { ...existingData };
    
    if (result.teminatlar) updatedData.teminatlar = result.teminatlar;
    if (result.muafiyet) updatedData.muafiyet = result.muafiyet;
    if (result.ozel_sartlar) updatedData['özel_şartlar'] = result.ozel_sartlar;
    if (result.indirimler) updatedData.indirimler = result.indirimler;
    if (result.suggestions) updatedData._suggestions = result.suggestions;

    await base44.asServiceRole.entities.PolicyRecord.update(record.id, { extracted_data: updatedData });

    return Response.json({
      success: true,
      teminatlar: result.teminatlar || existingData.teminatlar || null,
      muafiyet: result.muafiyet || existingData.muafiyet || null,
      ozel_sartlar: result.ozel_sartlar || existingData['özel_şartlar'] || null,
      indirimler: result.indirimler || existingData.indirimler || null,
      suggestions: result.suggestions || [],
      skipped_fields: allFieldsExist ? 'all (already extracted by extractPdfData)' : 'none'
    });

  } catch (error) {
    console.error('extractAllSpecialFields error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});