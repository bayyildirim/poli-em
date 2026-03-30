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

    const [processingRecords, failedRecords, pendingTemplateRecords] = await Promise.all([
      withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 100)),
      withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'failed' }, '-updated_date', 100)),
      withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending_template' }, '-updated_date', 200))
    ]);

    const now = Date.now();
    const thresholdMs = STUCK_THRESHOLD_MINUTES * 60 * 1000;

    const stuckProcessing = processingRecords.filter(record => {
      const updatedAt = new Date(record.updated_date).getTime();
      return (now - updatedAt) > thresholdMs;
    });

    const stuckRecords = [...stuckProcessing, ...failedRecords];

    // pending_template kayıtları için şablon var mı kontrol et, varsa pending'e al
    const templates = await withRetry(() => base44.asServiceRole.entities.PolicyTemplate.list('-created_date', 500)).catch(() => []);
    
    const normalizeText = (v = '') => String(v).trim().toLowerCase()
      .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
      .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
      .replace(/[^a-z0-9]/g, '');

    const nowReadyRecords = pendingTemplateRecords.filter(record => {
      const desc = record.extracted_data?.description;
      if (!desc || !record.company_id) return false;
      const descNorm = normalizeText(desc);
      return templates.some(t => {
        if (t.company_id !== record.company_id) return false;
        const tmplNorm = normalizeText(t.extracted_data?.description || '');
        return tmplNorm && (tmplNorm === descNorm || tmplNorm.includes(descNorm) || descNorm.includes(tmplNorm));
      });
    });

    let resetCount = 0;
    let retriggeredCount = 0;

    for (const record of stuckRecords) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      }));
      await wait(300);
      resetCount++;
    }

    for (const record of nowReadyRecords) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      }));
      await wait(300);
      retriggeredCount++;
    }

    console.log(`[RESET] ${resetCount} takılı kayıt, ${retriggeredCount} pending_template kayıt 'pending' yapıldı.`);
    return Response.json({ success: true, reset: resetCount, retriggered: retriggeredCount });

  } catch (error) {
    console.error('resetStuckProcessingRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});