import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try {
    body = await req.json();
  } catch (_) {}

  const { record_id, file_url, policy_type_id } = body;

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role === 'viewer') {
      return Response.json({ error: 'Bu işlem için yetkiniz yok' }, { status: 403 });
    }

    if (!record_id || !file_url || !policy_type_id) {
      return Response.json({ error: 'Eksik parametreler: record_id, file_url, policy_type_id gerekli' }, { status: 400 });
    }

    // Get policy type with extraction fields
    const policyTypes = await base44.asServiceRole.entities.PolicyType.filter({ id: policy_type_id });
    if (!policyTypes || policyTypes.length === 0) {
      return Response.json({ error: 'Poliçe türü bulunamadı' }, { status: 404 });
    }
    const policyType = policyTypes[0];
    const fields = policyType.extraction_fields || [];

    if (fields.length === 0) {
      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: 'failed',
        extraction_error: 'Bu poliçe türü için çıkarılacak alan tanımlanmamış'
      });
      return Response.json({ error: 'Alan tanımı yok' }, { status: 400 });
    }

    // Update status to processing
    await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
      extraction_status: 'processing'
    });

    // Build JSON schema for extraction
    const properties = {};
    for (const field of fields) {
      let fieldSchema = { description: field.extraction_hint || field.label };
      if (field.type === 'number' || field.type === 'currency') {
        fieldSchema.type = 'number';
      } else {
        fieldSchema.type = 'string';
      }
      properties[field.key] = fieldSchema;
    }

    const fieldDescriptions = fields.map(f => {
      const typeDesc = f.type === 'currency'
        ? 'Para birimi olarak sadece sayısal değer (örn: 15000.50)'
        : f.type === 'number'
        ? 'Sayısal değer'
        : f.type === 'date'
        ? 'Tarih YYYY-MM-DD formatında'
        : 'Metin olarak';
      return `- ${f.label} (key: "${f.key}"): ${typeDesc}${f.extraction_hint ? ' | İpucu: ' + f.extraction_hint : ''}`;
    }).join('\n');

    const prompt = `Bu bir sigorta poliçesi PDF belgesidir. Aşağıdaki alanları belgeden aynen çıkar:

${fieldDescriptions}

Kurallar:
- Para birimi alanları için sadece sayısal değer döndür (TL işareti, nokta/virgül ayracı olmadan. Örn: 15000.50)
- Tarihler için YYYY-MM-DD formatını kullan
- Bulamadığın alanlar için null döndür  
- Veriyi olduğu gibi al, yorum yapma
- Sadece JSON formatında yanıt ver`;

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [file_url],
      response_json_schema: {
        type: 'object',
        properties
      }
    });

    await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
      extracted_data: result,
      extraction_status: 'completed',
      extraction_error: null
    });

    return Response.json({ success: true, extracted_data: result });

  } catch (error) {
    console.error('Extraction error:', error.message);
    if (record_id) {
      await base44.asServiceRole.entities.PolicyRecord.update(record_id, {
        extraction_status: 'failed',
        extraction_error: error.message
      }).catch(() => {});
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});