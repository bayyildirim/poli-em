import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      await wait(2000 * (attempt + 1) + Math.random() * 1000);
    }
  }
  throw lastError;
};

// Tarihe göre kur çek — LLM'den internetten güncel veri iste
const fetchExchangeRateForDate = async (base44, currency, date) => {
  if (!currency || currency.toUpperCase() === 'TRY') return null;
  try {
    const result = await withRetry(() => base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `${date} tarihinde 1 ${currency.toUpperCase()} kaç Türk Lirası (TRY) ediyordu? Sadece sayısal değeri döndür. Eğer tam o tarihi bulamazsan en yakın iş gününün kurunu ver. Örn: 38.50`,
      add_context_from_internet: true,
      response_json_schema: {
        type: 'object',
        properties: {
          rate: { type: 'number', description: '1 döviz = ? TRY kuru' }
        }
      },
      model: 'gemini_3_flash'
    }));
    const rate = result?.rate;
    if (rate && typeof rate === 'number' && rate > 1) {
      return rate;
    }
    return null;
  } catch (e) {
    console.warn(`[EXCHANGE] ${currency} ${date} kuru alınamadı:`, e.message);
    return null;
  }
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    let body = {};
    try { body = await req.json(); } catch (_) {}
    const dryRun = body.dry_run === true;
    const limitCount = body.limit || 500;

    console.log(`[FILL-RATES] Başlatılıyor... dryRun=${dryRun}, limit=${limitCount}`);

    // Tüm poliçeleri çek
    const allRecords = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('-created_date', limitCount)
    );

    // Dövizli olup kur=1 veya kur=null olan kayıtları bul
    const needsUpdate = allRecords.filter(r => {
      const data = r.extracted_data || {};
      const currency = String(data.para_birimi || '').toUpperCase();
      const kur = data.kur;
      if (!currency || currency === 'TRY' || currency === 'TL' || currency === '₺' || currency === '') return false;
      // Kur eksik veya 1 (yanlış varsayılan)
      return !kur || kur === 1 || kur === 0;
    });

    console.log(`[FILL-RATES] Toplam: ${allRecords.length}, Kur eksik/hatalı: ${needsUpdate.length}`);

    if (dryRun) {
      const preview = needsUpdate.slice(0, 20).map(r => ({
        id: r.id,
        file_name: r.file_name,
        company: r.company_name,
        currency: r.extracted_data?.para_birimi,
        current_kur: r.extracted_data?.kur,
        tanzim: r.extracted_data?.tanzim_tarihi
      }));
      return Response.json({
        success: true,
        dry_run: true,
        total_records: allRecords.length,
        needs_update: needsUpdate.length,
        preview
      });
    }

    // Tarihe göre kur cache'i — aynı tarih+döviz için tekrar API çağrısı yapma
    const rateCache = new Map();
    let updatedCount = 0;
    let failedCount = 0;
    const results = [];

    for (const record of needsUpdate) {
      const data = record.extracted_data || {};
      const currency = String(data.para_birimi || '').toUpperCase();
      const tanzimDate = data.tanzim_tarihi || data.baslangic_tarihi || '';

      if (!tanzimDate) {
        console.log(`[SKIP] ${record.file_name} — tanzim tarihi yok`);
        failedCount++;
        results.push({ id: record.id, file_name: record.file_name, status: 'skipped', reason: 'tanzim_tarihi yok' });
        continue;
      }

      const cacheKey = `${currency}_${tanzimDate}`;
      let rate = rateCache.get(cacheKey);

      if (rate === undefined) {
        rate = await fetchExchangeRateForDate(base44, currency, tanzimDate);
        rateCache.set(cacheKey, rate);
        // Rate limit'e takılmamak için bekle
        await wait(1500);
      }

      if (!rate) {
        console.log(`[FAIL] ${record.file_name} — ${currency} ${tanzimDate} kuru bulunamadı`);
        failedCount++;
        results.push({ id: record.id, file_name: record.file_name, status: 'failed', reason: 'kur bulunamadı' });
        continue;
      }

      // Kaydı güncelle — canlı kurla dolduruldu, kaynağı işaretle (UI farklı renk gösterir)
      const updatedData = { ...data, kur: rate, kur_source: 'live' };
      await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extracted_data: updatedData
        })
      );

      console.log(`[OK] ${record.file_name} — ${currency} ${tanzimDate} → ${rate} TRY`);
      updatedCount++;
      results.push({ id: record.id, file_name: record.file_name, status: 'updated', currency, date: tanzimDate, rate });
    }

    console.log(`[FILL-RATES] Tamamlandı: ${updatedCount} güncellendi, ${failedCount} başarısız`);

    return Response.json({
      success: true,
      total_records: allRecords.length,
      needs_update: needsUpdate.length,
      updated: updatedCount,
      failed: failedCount,
      cached_rates: Object.fromEntries(rateCache),
      results: results.slice(0, 50)
    });
  } catch (error) {
    console.error('[FILL-RATES] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});