import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const STUCK_THRESHOLD_MINUTES = 5;

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const withRetry = async (fn, attempts = 5) => {
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (e) {
      if (i === attempts - 1) throw e;
      await wait(2000 * (i + 1));
    }
  }
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Sadece "processing" durumunda takılı kalan kayıtları çek
    const processingRecords = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 100)
    );

    const now = Date.now();
    const thresholdMs = STUCK_THRESHOLD_MINUTES * 60 * 1000;

    // 5+ dakikadır processing'de takılı kalan kayıtları bul
    const stuckRecords = processingRecords.filter(record => {
      const updatedAt = new Date(record.updated_date).getTime();
      return (now - updatedAt) > thresholdMs;
    });

    let resetCount = 0;

    for (const record of stuckRecords) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      }));
      await wait(300);
      resetCount++;
    }

    // pending_template kayıtlarına DOKUNMA — onlar şablon eklendiğinde
    // retryOnTemplateAdded otomasyonu ile tetiklenir.
    // failed kayıtlarına DOKUNMA — sonsuz döngü oluşturur.

    console.log(`[RESET] ${resetCount} takılı processing kayıt 'pending' yapıldı.`);
    return Response.json({ success: true, reset: resetCount });

  } catch (error) {
    console.error('resetStuckProcessingRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});