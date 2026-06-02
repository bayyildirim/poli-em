import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Zeyil primlerini tablo analizi üzerinden doğru belirler.
 * "ZEYIL PRİM BİLGİLERİ" veya "SON ÖDEME PLANI" tablolarından eksik/yanlış çıkarılan prim değerlerini düzeltir.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { record_id, ai_insights } = await req.json();

    if (!record_id) {
      return Response.json({ error: 'record_id required' }, { status: 400 });
    }

    const record = await base44.entities.PolicyRecord.filter({ id: record_id }, null, 1)
      .then(r => r?.[0])
      .catch(() => null);

    if (!record) {
      return Response.json({ error: 'Record not found' }, { status: 404 });
    }

    const docType = record.document_type || (String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : 'Zeyil');
    if (docType !== 'Zeyil') {
      return Response.json({ skipped: true, message: 'Only zeyil documents need correction' });
    }

    const insights = ai_insights || record.extracted_data?._ai_insights;
    if (!insights) {
      return Response.json({ skipped: true, message: 'No AI insights available' });
    }

    const tables = insights.tables || [];
    const zeyilPrimTable = tables.find(t => {
      const title = String(t.title || '').toLocaleLowerCase('tr-TR');
      return title.includes('zeyil') && (title.includes('prim') || title.includes('ödeme'));
    });

    if (!zeyilPrimTable || !zeyilPrimTable.rows) {
      return Response.json({ skipped: true, message: 'Zeyil prim table not found' });
    }

    // "Brüt Prim" veya "Brüt Vergi" satırını bul
    const primRow = zeyilPrimTable.rows.find(row => {
      const cellText = (row[0] || '').toLocaleLowerCase('tr-TR');
      return cellText.includes('brüt') || cellText.includes('toplam');
    });

    if (!primRow || !primRow[primRow.length - 1]) {
      return Response.json({ skipped: true, message: 'Prim value row not found' });
    }

    // Son sütundaki değeri al ve numera dönüştür
    const primValueStr = String(primRow[primRow.length - 1])
      .replace(/[^\d.,\-]/g, '')
      .replace(/\./g, '')
      .replace(',', '.');

    const primValue = parseFloat(primValueStr);

    if (isNaN(primValue)) {
      return Response.json({ skipped: true, message: 'Could not parse prim value' });
    }

    // Prim değeri değişmişse güncelle
    const current = record.extracted_data?.['brüt_prim'] || record.extracted_data?.brut_prim;
    if (current !== primValue) {
      const updated = {
        ...record.extracted_data,
        'brüt_prim': primValue,
        brut_prim: primValue
      };

      await base44.entities.PolicyRecord.update(record_id, { extracted_data: updated });
      return Response.json({ success: true, old_value: current, new_value: primValue });
    }

    return Response.json({ skipped: true, message: 'Prim value already correct' });
  } catch (error) {
    console.error('Correction error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});