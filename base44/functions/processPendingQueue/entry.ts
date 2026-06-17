import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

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

    // Otomasyon (no auth) veya admin tarafından çağrılabilir
    const processing = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 20));

    // Takılı processing kayıtları (90 sn+) tekrar pending'e çevir, böylece kapasite serbest kalır
    const staleCutoff = Date.now() - 90 * 1000;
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
      // Kapasite dolu ama hâlâ bekleyen varsa, kısa süre sonra tekrar tetikle ki
      // slotlar boşaldıkça (stale temizliği / tamamlanma) devam etsin.
      const pendingNow = await base44.asServiceRole.entities.PolicyRecord
        .filter({ extraction_status: 'pending' }, 'created_date', 1).catch(() => []);
      if ((pendingNow || []).length > 0) {
        wait(15000).then(() => base44.functions.invoke('processPendingQueue', {
          internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
        })).catch(() => {});
      }
      return Response.json({ success: true, message: 'Kapasite dolu', active_processing: activeProcessing, queued: 0 });
    }

    // "pending_save": veri zaten çıkarılmış, sadece kaydetme adımı kaldı.
    // LLM'i tekrar çalıştırmadan doğrudan "completed" yap (kredi/zaman tasarrufu).
    const pendingSave = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending_save' }, 'created_date', 50)).catch(() => []);
    let savedCount = 0;
    for (const rec of (pendingSave || [])) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(rec.id, {
        extraction_status: 'completed',
        extraction_error: null
      })).then(() => { savedCount += 1; }).catch(() => {});
      await wait(200);
    }

    // Tek bir kaydı baştan sona işleyen yardımcı.
    const processOne = async (record) => {
      try {
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: 'processing',
          extraction_error: null
        }));
        await withRetry(() => base44.asServiceRole.functions.invoke('extractPdfData', {
          record_id: record.id,
          file_url: record.file_url,
          policy_type_id: record.policy_type_id,
          rerun_batch_id: record.rerun_batch_id || null,
          internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
        }), 3);
        return { id: record.id, status: 'processed' };
      } catch (e) {
        // 403/yetki ya da geçici hata: kaydı "failed" yapma, "pending"e geri al ki
        // tekrar denensin (kayıt kaybolmasın).
        const msg = String(e?.message || '').toLowerCase();
        const isAuthOrTransient = e?.status === 403 || e?.status === 429 || e?.status === 502 ||
          msg.includes('403') || msg.includes('rate limit') || msg.includes('429') || msg.includes('502');
        await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          extraction_status: isAuthOrTransient ? 'pending' : 'failed',
          extraction_error: isAuthOrTransient ? null : e.message
        }).catch(() => {});
        return { id: record.id, error: e.message };
      }
    };

    // İşlenen poliçe numaralarını takip et — eşzamanlı kuyruk tetiklemelerinde
    // aynı kaydı iki kez almamak için.
    const taken = new Set();
    const results = [];
    let slotsAvailable = capacity;

    // Kayan pencere (sliding window): her zaman MAX_CONCURRENT kadar kayıt
    // eşzamanlı işlensin. Biri biter bitmez yenisi alınır; hep dolu kalır.
    const pullNext = async () => {
      const batch = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, 'created_date', 20)
      ).catch(() => []);
      return (batch || []).find(r => r.file_url && !taken.has(r.id)) || null;
    };

    // Tek çağrıda işlenecek MAKSİMUM kayıt — fonksiyonun timeout/500 olmasını önler.
    // Daha fazla bekleyen varsa fonksiyon kendini tekrar tetikler (chain).
    const MAX_PER_INVOCATION = 9;

    const runner = async () => {
      while (results.length < MAX_PER_INVOCATION) {
        const next = await pullNext();
        if (!next) break;
        taken.add(next.id);
        const res = await processOne(next);
        results.push(res);
      }
    };

    // capacity kadar paralel "runner" başlat; her biri bir slot temsil eder.
    await Promise.all(Array.from({ length: Math.max(1, slotsAvailable) }, () => runner()));

    // Hâlâ bekleyen kayıt varsa kendini tekrar tetikle (yeni çağrı = taze süre limiti).
    const stillPending = await base44.asServiceRole.entities.PolicyRecord
      .filter({ extraction_status: 'pending' }, 'created_date', 1).catch(() => []);
    if ((stillPending || []).length > 0) {
      base44.functions.invoke('processPendingQueue', {
        internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
      }).catch(() => {});
    }

    return Response.json({ success: true, active_processing: activeProcessing, processed: results.length, saved: savedCount, results });
  } catch (error) {
    console.error('processPendingQueue error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});