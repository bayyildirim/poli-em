import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json();
    const limit = Math.min(200, Math.max(1, Number(body.limit) || 100));
    const query = {
      'extracted_data.para_birimi': { $in: ['USD', 'EUR', 'GBP'] },
      $or: [
        { 'extracted_data.kur_source': 'live' },
        { 'extracted_data.kur': { $exists: false } },
        { 'extracted_data.kur': null },
        { 'extracted_data.kur': 0 },
        { 'extracted_data.kur': 1 }
      ]
    };
    const records = await base44.asServiceRole.entities.PolicyRecord.filter(query, 'id', limit);
    const eligible = records.filter(r => !(r.extracted_data?._manual_fields || []).includes('kur'));
    if (body.dry_run === true) return Response.json({ success: true, dry_run: true, needs_update: eligible.length,
      preview: eligible.slice(0, 20).map(r => ({ id: r.id, file_name: r.file_name, currency: r.extracted_data?.para_birimi, current_kur: r.extracted_data?.kur, tanzim: r.extracted_data?.tanzim_tarihi })) });
    const cache = new Map();
    const results = [];
    const updates = [];
    for (const record of eligible) {
      const data = record.extracted_data || {};
      // Tarih yoksa/ileri tarihliyse getExchangeRates en son yayımlanan kuru döndürür
      const date = data.tanzim_tarihi || '';
      if (!cache.has(date)) {
        const response = await base44.functions.invoke('getExchangeRates', { date })
          .catch(error => ({ data: { success: false, error: error.message } }));
        cache.set(date, response.data);
      }
      const historical = cache.get(date);
      const rate = historical.rates?.[data.para_birimi];
      if (!historical.success || !(rate > 0)) { results.push({ id: record.id, status: 'skipped', reason: 'Kur bulunamadı' }); continue; }
      updates.push({ id: record.id, extracted_data: {
        ...data, kur: rate, kur_source: historical.source === 'latest' ? 'latest' : 'historical', kur_date: historical.date,
        kur_requested_date: historical.requested_date,
        _auto_filled: [...new Set([...(data._auto_filled || []), 'kur'])]
      } });
      results.push({ id: record.id, status: 'updated', date: historical.date, rate });
    }
    if (updates.length) await base44.asServiceRole.entities.PolicyRecord.bulkUpdate(updates);
    return Response.json({ success: true, needs_update: eligible.length, updated: results.filter(r => r.status === 'updated').length,
      skipped: results.filter(r => r.status !== 'updated').length, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});