import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { record_id, skip_if_set } = await req.json();

    if (!record_id) {
      return Response.json({ error: 'record_id required' }, { status: 400 });
    }

    const record = await base44.entities.PolicyRecord.filter({ id: record_id }, null, 1).then(r => r?.[0]).catch(() => null);
    if (!record) return Response.json({ error: 'Record not found' }, { status: 404 });

    const extractedData = record.extracted_data || {};
    const rawZeyil = String(extractedData.police_zeyil_adi || record.document_type || '').trim();
    const rawNorm = rawZeyil.toLocaleLowerCase('tr-TR');
    
    // Zeyil değilse skip
    const isPolice = ['poliçe', 'police', 'ana poliçe', 'yenileme'].some(k => rawNorm.includes(k));
    if (isPolice) return Response.json({ skipped: true, message: 'Not a zeyil document' });

    // Zeyil_type zaten doğruysa skip
    if (skip_if_set && record.zeyil_type && ['plus', 'minus', 'zero'].includes(record.zeyil_type)) {
      return Response.json({ skipped: true, message: 'Already set' });
    }

    // Prim değerlerini topla
    const primFieldKeys = ['prim', 'brüt_prim', 'prim_tutarı', 'net_prim', 'tazminat'];
    let totalPremium = 0;
    let hasValue = false;
    
    for (const key of primFieldKeys) {
      const val = extractedData[key];
      if (val != null && val !== '' && !isNaN(parseFloat(val))) {
        totalPremium += parseFloat(val);
        hasValue = true;
      }
    }

    if (!hasValue) return Response.json({ skipped: true, message: 'No prim values found' });

    // İade/iptal kelimeleri varsa negatif yap
    const fullText = JSON.stringify(extractedData).toLocaleLowerCase('tr-TR');
    const hasIade = fullText.includes('iade') || fullText.includes('iptal') || fullText.includes('devir') || fullText.includes('fesih');
    if (hasIade && totalPremium > 0) totalPremium = -Math.abs(totalPremium);

    // Kategori belirle
    let detectedCategory = null;
    if (totalPremium === 0) detectedCategory = 'zero';
    else if (totalPremium < 0) detectedCategory = 'minus';
    else detectedCategory = 'plus';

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