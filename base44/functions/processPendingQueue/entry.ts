import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (err) => err?.status === 429 || String(err?.message || '').toLowerCase().includes('rate limit');
const withRetry = async (op, maxAttempts = 5) => {
  let lastErr;
  for (let i = 0; i < maxAttempts; i++) {
    try { return await op(); } catch (e) {
      lastErr = e;
      if (!isRateLimitError(e) || i === maxAttempts - 1) throw e;
      await wait(Math.min(20000, 2000 * (i + 1)));
    }
  }
  throw lastErr;
};

const MAX_CONCURRENT = 3;

// Bekleyen (pending) kayıtları, kapasite kadar doğrudan işleme alır.
// Her 5 dakikada bir otomasyon ile çalışır; entity-automation tetiklenmese bile
// pending kuyruğunun ilerlemesini garanti eder.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || !['admin', 'operator'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Yetkili kullanıcı veya zamanlanmış yönetici çağrısı.
    const processing = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 20));

    // Takılı processing kayıtları (90 sn+) tekrar pending'e çevir, böylece kapasite serbest kalır
    const staleCutoff = Date.now() - 10 * 60 * 1000;
    let activeProcessing = 0;
    for (const p of processing) {
      const updatedAt = new Date(p.updated_date || p.created_date || 0).getTime();
      if (updatedAt && updatedAt < staleCutoff) {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(p.id, {
          extraction_status: 'pending',
          extraction_error: 'Takılı işlem tekrar kuyruğa alındı.'
        })).catch(() => {});
      } else {
        activeProcessing += 1;
      }
    }

    const capacity = MAX_CONCURRENT - activeProcessing;
    if (capacity <= 0) {
      // Self-chain kaldırıldı: kapasite doluysa bekleme yok, 15dk'lik zamanlanmış
      // tetikleyici slotlar boşaldıkça devam ettirir. Bu gereksiz fonksiyon
      // çağrılarını (kredi israfı) önler.
      return Response.json({ success: true, message: 'Kapasite dolu', active_processing: activeProcessing, queued: 0 });
    }

    // Başarısız kaydetmede çıkarılan veri kalıcı olmayabilir; doğrulamasız completed yapma.
    const pendingSave = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending_save' }, 'created_date', 50));
    let savedCount = 0;
    if (pendingSave.length) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.bulkUpdate(pendingSave.map(r => ({
        id: r.id, extraction_status: 'pending', extraction_error: null
      }))));
    }

    // Tek bir kaydı baştan sona işleyen yardımcı.
    const processOne = async (record) => {
      try {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: 'processing',
          extraction_error: null
        }));
        const response = await withRetry(() => base44.functions.invoke('extractPdfData', {
          record_id: record.id,
          file_url: record.file_url,
          policy_type_id: record.policy_type_id,
          use_llm: false,
          force_extract: true,
          rerun_batch_id: record.rerun_batch_id || null,
          internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
        }), 3);
        const current = await base44.asServiceRole.entities.PolicyRecord.get(record.id);
        return { id: record.id, status: current.extraction_status, message: current.extraction_error || response.data?.message || null };
      } catch (e) {
        // 403/yetki ya da geçici hata: kaydı "failed" yapma, "pending"e geri al ki
        // tekrar denensin (kayıt kaybolmasın).
        const msg = String(e?.message || '').toLowerCase();
        const isAuthOrTransient = e?.status === 403 || e?.status === 429 || e?.status === 500 || e?.status === 502 || e?.status === 503 || e?.status === 504 ||
          msg.includes('403') || msg.includes('rate limit') || msg.includes('429') || msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('504') || msg.includes('timeout');
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: isAuthOrTransient ? 'pending' : 'failed',
          extraction_error: isAuthOrTransient ? null : e.message
        }).catch(() => {});
        return { id: record.id, error: e.message };
      }
    };

    // Kuyruğu bir kez oku; her kayıt yalnızca bir worker tarafından alınır.
    const MAX_PER_INVOCATION = 24;
    const deadline = Date.now() + 95 * 1000;
    const batch = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, 'created_date', MAX_PER_INVOCATION));
    const results = [];
    let cursor = 0;
    const runner = async () => {
      while (cursor < batch.length && Date.now() < deadline) {
        const next = batch[cursor++];
        if (!next.file_url) {
          await base44.asServiceRole.entities.PolicyRecord.update(next.id, { extraction_status: 'incomplete_data', extraction_error: 'PDF dosyası bulunamadı.' });
          results.push({ id: next.id, status: 'incomplete_data' });
          continue;
        }
        results.push(await processOne(next));
      }
    };
    await Promise.all(Array.from({ length: capacity }, () => runner()));

    // Self-chain kaldırıldı: bekleyen kayıt varsa 15dk'lik zamanlanmış tetikleyici
    // devam ettirir. Kendini tekrar tetiklemek gereksiz kredi harcıyordu.
    return Response.json({ success: true, active_processing: activeProcessing, processed: results.length, saved: savedCount, results });
  } catch (error) {
    console.error('processPendingQueue error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});