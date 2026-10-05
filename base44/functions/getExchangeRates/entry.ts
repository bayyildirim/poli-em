import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    const raw = String(body.date || '').trim();
    const tr = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    const date = tr ? `${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}` : raw.slice(0, 10);
    const parsed = new Date(`${date}T00:00:00Z`);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date > today) {
      return Response.json({ error: 'Geçerli bir geçmiş düzenleme tarihi gerekli.' }, { status: 400 });
    }
    const res = await fetch(`https://api.frankfurter.dev/v1/${date}?base=TRY&symbols=USD,EUR,GBP`);
    if (!res.ok) return Response.json({ error: 'Düzenleme tarihindeki kur alınamadı.' }, { status: 502 });
    const json = await res.json();
    if (!json.date || json.date > date || ['USD', 'EUR', 'GBP'].some(c => !(json.rates?.[c] > 0))) {
      return Response.json({ error: 'Tarihsel kur verisi geçersiz.' }, { status: 502 });
    }
    const rates = Object.fromEntries(['USD', 'EUR', 'GBP'].map(c => [c, Number((1 / json.rates[c]).toFixed(6))]));
    return Response.json({ success: true, rates, requested_date: date, date: json.date, source: 'historical' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});