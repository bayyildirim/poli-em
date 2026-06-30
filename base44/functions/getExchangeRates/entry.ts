import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Güncel döviz kurlarını (USD, EUR, GBP -> TRY) döndürür.
// Kaynak: açık ve ücretsiz frankfurter.app API'si. Hata olursa makul varsayılanlara düşer.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const fallback = { USD: 32.5, EUR: 35, GBP: 41 };
    let rates = { ...fallback };

    try {
      const res = await fetch('https://api.frankfurter.app/latest?from=TRY&to=USD,EUR,GBP');
      if (res.ok) {
        const json = await res.json();
        const r = json?.rates || {};
        // API TRY bazlı verir (1 TRY = x USD); tersini alıp 1 USD = ? TRY yaparız
        if (r.USD > 0) rates.USD = 1 / r.USD;
        if (r.EUR > 0) rates.EUR = 1 / r.EUR;
        if (r.GBP > 0) rates.GBP = 1 / r.GBP;
      }
    } catch (_e) {
      // Ağ hatası — fallback kullanılır
    }

    return Response.json({
      success: true,
      rates: {
        USD: Number(rates.USD.toFixed(4)),
        EUR: Number(rates.EUR.toFixed(4)),
        GBP: Number(rates.GBP.toFixed(4)),
      },
      fetched_at: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});