import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { record_id } = await req.json();

    if (!record_id) {
      return Response.json({ error: 'record_id required' }, { status: 400 });
    }

    const record = await base44.entities.PolicyRecord.filter({ id: record_id }, null, 1)
      .then(r => r?.[0])
      .catch(() => null);

    if (!record) {
      return Response.json({ error: 'Record not found' }, { status: 404 });
    }

    const extractedData = record.extracted_data || {};
    const docType = extractedData.police_zeyil_adi
      ? (String(extractedData.police_zeyil_adi).toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : 'Zeyil')
      : null;

    // Zeyil değilse kategori belirlenemiyor
    if (docType !== 'Zeyil') {
      return Response.json({ skipped: true, message: 'Not a zeyil document' });
    }

    // Prim değerlerini kontrol et
    const primFieldKeys = ['prim', 'brüt_prim', 'prim_tutarı'];
    const primVals = primFieldKeys
      .map(k => extractedData[k])
      .filter(v => v != null && v !== '' && !isNaN(parseFloat(v)))
      .map(v => parseFloat(v));

    if (primVals.length === 0) {
      return Response.json({ skipped: true, message: 'No prim values found' });
    }

    const allZero = primVals.every(p => p === 0);
    const allNegative = primVals.every(p => p < 0);
    const allPositive = primVals.every(p => p > 0);

    let detectedCategory = null;
    if (allZero) detectedCategory = 'zero';
    else if (allNegative) detectedCategory = 'minus';
    else if (allPositive) detectedCategory = 'plus';

    if (!detectedCategory) {
      return Response.json({ skipped: true, message: 'Mixed prim values' });
    }

    // Zeyil_type değişmişse güncelle
    if (record.zeyil_type !== detectedCategory) {
      await base44.entities.PolicyRecord.update(record_id, { zeyil_type: detectedCategory });
      return Response.json({ success: true, old: record.zeyil_type, new: detectedCategory });
    }

    return Response.json({ skipped: true, message: 'Already correct' });
  } catch (error) {
    console.error('Detection error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});