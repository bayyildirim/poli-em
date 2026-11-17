import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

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
      // Sabit 1sn bekle — uzun exponential backoff yürütme süresini aşırı uzatıyor.
      await wait(1000);
    }
  }

  throw lastError;
};

const MAX_CONCURRENT_EXTRACTIONS = 3;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    const watcherToken = req.headers.get('x-watcher-token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');
    const isWatcher = !!(watcherToken && expectedToken && watcherToken === expectedToken);
    if (!isWatcher && !user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    let body = {};
    try {
      body = await req.json();
    } catch (_) {}

    const recordId = body?.record_id || body?.event?.entity_id;
    const eventType = body?.event?.type;
    const changedFields = Array.isArray(body?.changed_fields) ? body.changed_fields : [];

    if (!recordId) {
      return Response.json({ skipped: true, reason: 'No automation payload' });
    }

    if (eventType === 'update') {
      const shouldRun = changedFields.includes('extraction_status') || changedFields.includes('policy_type_id') || changedFields.includes('file_url');
      if (!shouldRun) {
        return Response.json({ skipped: true, reason: 'Irrelevant update', record_id: recordId });
      }
    }

    const records = body?.payload_too_large || !body?.data
      ? await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ id: recordId }, null, 1))
      : [body.data];

    const record = records[0];

    if (!isWatcher && user.role !== 'admin') {
      const uBranch = user.branch_id || user.data?.branch_id;
      const uExtra = user.extra_branch_ids || user.data?.extra_branch_ids || [];
      // branch_id boş kayıtlar da erişime kapalıdır (admin veya watcher tokenı gerekir).
      const canAccessRecord = record?.branch_id && (record.branch_id === uBranch || uExtra.includes(record.branch_id));
      if (!canAccessRecord) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    if (!record) {
      return Response.json({ skipped: true, reason: 'Record not found', record_id: recordId });
    }

    if (record.extraction_status !== 'pending') {
      return Response.json({ skipped: true, reason: 'Status is not pending', record_id: recordId });
    }

    // YÜK KORUMASI: Watcher toplu yükleme yaparken her yeni kayıt anlık çıkarımı başlatınca
    // yükleme fonksiyonu (pushPdf) platform zaman aşımına düşüp 503 devre kesicisini tetikliyordu.
    // Kuyruk belirli bir uzunluğa ulaştıysa anlık çıkarım yapılmaz; kayıt "pending" kalır ve
    // 5 dakikalık kuyruk akışı işler.
    const pendingCount = await base44.asServiceRole.entities.PolicyRecord.count({ extraction_status: 'pending' })
      .catch(() => 0);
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

    // 🛡️ FAST-SKIP (LLM'siz): Kayıt zaten tam ve şirket/tür atanmışsa LLM çağırma.
    // Sadece otomatik tetiklemelerde devreye girer; force_extract/rerun_batch_id varsa atlanır.
    const hasValue = (v) => {
      if (v === null || v === undefined) return false;
      if (typeof v === 'string') return v.trim() !== '';
      return true;
    };
    const ex = record.extracted_data || {};
    if (!record.rerun_batch_id && record.company_id && record.policy_type_id) {
      const cn = String(record.company_name || '').toLocaleLowerCase('tr-TR');
      const tn = String(record.policy_type_name || '').toLocaleLowerCase('tr-TR');
      const isAllianzSaglik = cn.includes('allianz') && (tn.includes('sağlık') || tn.includes('saglik') || tn.includes('tamamlay'));
      const rzt = String(record.zeyil_type || '').trim().toLocaleLowerCase('tr-TR');
      const isZeyilGeneric = record.document_type === 'Zeyil' && (!rzt || rzt === 'zeyil');
      const hasCore = hasValue(ex.police_no) && hasValue(ex.adi_soyadi || ex.sigortali_adi) && hasValue(ex.tanzim_tarihi) && hasValue(ex.brüt_prim ?? ex.prim) && hasValue(ex.description) && hasValue(ex.police_zeyil_adi) && hasValue(ex.para_birimi);
      if (hasCore && !isAllianzSaglik && !isZeyilGeneric) {
        const newStatus = record.used_template_number ? 'completed' : 'pending_template';
        const newError = record.used_template_number ? null : 'Şablon eşleşmesi bekleniyor.';
        console.log(`[RUNPENDING FAST-SKIP] ${recordId} → ${newStatus} (LLM çağrılmadı)`);
        await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(recordId, {
          extraction_status: newStatus,
          extraction_error: newError
        }));
        return Response.json({ success: true, skipped: true, fast_skip: true, record_id: recordId, status: newStatus });
      }
    }

    const processingRecords = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, '-updated_date', 20));
    const activeProcessingCount = processingRecords.filter(item => item.id !== recordId).length;

    if (activeProcessingCount >= MAX_CONCURRENT_EXTRACTIONS) {
      return Response.json({
        skipped: true,
        reason: 'Processing limit reached',
        record_id: recordId,
        active_processing: activeProcessingCount,
        max_concurrent: MAX_CONCURRENT_EXTRACTIONS
      });
    }

    await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(recordId, {
      extraction_status: 'processing',
      extraction_error: null
    }));

    const rerunBatchId = record.rerun_batch_id || null;

    try {
      const response = await withRateLimitRetry(() => base44.asServiceRole.functions.invoke('extractPdfData', {
        record_id: record.id,
        file_url: record.file_url,
        policy_type_id: record.policy_type_id,
        use_llm: false,
        force_extract: true,
        rerun_batch_id: rerunBatchId,
        internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
      }), 3);

      return Response.json({
        success: true,
        record_id: record.id,
        result: response?.data || null
      });
    } catch (invokeError) {
      console.error('extractPdfData invoke error:', invokeError?.response?.data || invokeError.message);
      // Sonsuz tetikleme döngüsünü önlemek için "pending"e geri dönmüyoruz:
      // pending'e dönmek anlık tetikleyiciyi yeniden çalıştırıp sürekli tekrar denemeye yol açıyordu.
      // Kayıt "failed" olarak işaretlenir, elle yeniden çalıştırılabilir.
      await base44.asServiceRole.entities.PolicyRecord.update(recordId, {
        extraction_status: 'failed',
        extraction_error: invokeError?.response?.data?.error || invokeError.message || 'Çıkarım çalıştırılamadı'
      }).catch(() => {});
      return Response.json({
        success: false,
        record_id: record.id,
        error: invokeError?.response?.data?.error || invokeError.message,
        details: invokeError?.response?.data || null
      });
    }
  } catch (error) {
    console.error('runPendingPolicyExtraction error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});