import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const errStr = String(error?.response?.data?.error || error?.response?.data?.message || error?.response?.data?.detail || error?.data?.message || error?.data?.detail || error?.message || '').toLowerCase();
  return errStr.includes('rate limit') || errStr.includes('too many requests') || error?.response?.status === 429 || error?.status === 429;
};

const withRateLimitRetry = async (operation, maxAttempts = 3) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(1000);
    }
  }
  throw lastError;
};

const MAX_CONCURRENT_EXTRACTIONS = 4;

Deno.serve(async (req) => {
  try {
    let body = {};
    try {
      body = await req.json();
    } catch (_) {}

    const dummyReq = new Request(req.url, { headers: req.headers });
    const base44 = createClientFromRequest(dummyReq);

    const watcherToken = req.headers.get('x-watcher-token') || body?.internal_secret;
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');
    const isWatcher = Boolean(watcherToken && expectedToken && String(watcherToken).trim() === String(expectedToken).trim());
    const user = isWatcher ? null : await base44.auth.me().catch(() => null);

    if (!isWatcher && !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const recordId = body?.record_id || body?.event?.entity_id || body?.data?.id;
    const eventType = body?.event?.type || body?.event_type;

    if (!recordId) {
      return Response.json({ skipped: true, reason: 'No automation payload' });
    }

    // Toplu güncelleme / durum geri alma olaylarında sonsuz döngüyü önlemek için
    // otomasyon yalnızca yeni oluşturulan kayıtlarda veya doğrudan çağrılarda çalışır.
    if (eventType === 'update') {
      return Response.json({ skipped: true, reason: 'Updates handled by queue', record_id: recordId });
    }

    // Watcher kayıt açarken aynı anda kendi anlık okumasını başlatır; çakışmaması için kısa bekle
    if (eventType === 'create' && body?.data?.uploaded_by === 'watcher-agent') {
      await wait(2500);
    }

    // Her zaman veritabanındaki güncel durumu kontrol et (bayat otomasyon verisine güvenme)
    const records = await withRateLimitRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter({ id: recordId }, null, 1)
    );
    const record = records?.[0];

    if (!record) {
      return Response.json({ skipped: true, reason: 'Record not found', record_id: recordId });
    }

    if (!isWatcher && user.role !== 'admin') {
      const uBranch = user.branch_id || user.data?.branch_id;
      const uExtra = user.extra_branch_ids || user.data?.extra_branch_ids || [];
      const canAccessRecord = record?.branch_id && (record.branch_id === uBranch || uExtra.includes(record.branch_id));
      if (!canAccessRecord) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    if (record.extraction_status !== 'pending') {
      return Response.json({ skipped: true, reason: 'Status is not pending', status: record.extraction_status, record_id: recordId });
    }

    // YÜK KORUMASI: Çok büyük toplu yükleme sırasında kuyruğa devret
    let pendingCount = 0;
    try {
      pendingCount = await base44.asServiceRole.entities.PolicyRecord.count({ extraction_status: 'pending' });
    } catch (_) {
      pendingCount = 0;
    }
    if (pendingCount > 25) {
      return Response.json({
        skipped: true,
        reason: 'Toplu yükleme yoğunluğu — kuyruk işleyecek',
        pending: pendingCount,
        record_id: recordId
      });
    }

    if (!record.file_url) {
      await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(recordId, {
        extraction_status: 'failed',
        extraction_error: 'Dosya bulunamadı'
      }));
      return Response.json({ skipped: true, reason: 'Missing file_url', record_id: recordId });
    }

    const processingRecords = await withRateLimitRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 20)
    );
    const staleCutoff = Date.now() - 3 * 60 * 1000;
    const activeProcessingCount = (processingRecords || []).filter(item => {
      if (item.id === recordId) return false;
      const t = new Date(item.updated_date || item.created_date || 0).getTime();
      return !t || t >= staleCutoff;
    }).length;

    if (activeProcessingCount >= MAX_CONCURRENT_EXTRACTIONS) {
      return Response.json({
        skipped: true,
        reason: 'Processing limit reached',
        record_id: recordId,
        active_processing: activeProcessingCount,
        max_concurrent: MAX_CONCURRENT_EXTRACTIONS
      });
    }

    const invokePayload = {
      record_id: record.id,
      file_url: record.file_url,
      policy_type_id: record.policy_type_id,
      use_llm: false,
      force_extract: true,
      rerun_batch_id: record.rerun_batch_id || null,
      internal_secret: expectedToken
    };

    try {
      let resultData = null;
      if (user) {
        const response = await withRateLimitRetry(() => base44.functions.invoke('extractPdfData', invokePayload), 2);
        resultData = response?.data || null;
      } else {
        const rawAppUrl = (req.headers.get('x-base44-app-url') || '').trim().replace(/\/+$/, '');
        const appBaseUrl = rawAppUrl.startsWith('https://') ? rawAppUrl : 'https://pdf-pulse-track.base44.app';
        const res = await fetch(`${appBaseUrl}/api/functions/extractPdfData`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-watcher-token': expectedToken || '' },
          body: JSON.stringify(invokePayload),
          signal: AbortSignal.timeout(45000),
        });
        if (!res.ok) throw new Error(`extractPdfData HTTP ${res.status}`);
        resultData = await res.json();
      }

      return Response.json({
        success: true,
        record_id: record.id,
        result: resultData
      });
    } catch (invokeError) {
      console.error('extractPdfData invoke error:', invokeError?.response?.data || invokeError.message);
      await base44.asServiceRole.entities.PolicyRecord.update(recordId, {
        extraction_status: 'pending',
        extraction_error: null
      }).catch(() => {});
      return Response.json({
        success: false,
        queued_for_retry: true,
        record_id: record.id,
        error: invokeError?.response?.data?.error || invokeError.message
      });
    }
  } catch (error) {
    console.error('runPendingPolicyExtraction error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});