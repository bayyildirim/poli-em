import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  const message = String(error?.response?.data?.message || error?.response?.data?.detail || error?.message || '').toLowerCase();
  return error?.response?.status === 429 || message.includes('rate limit');
};

const withRateLimitRetry = async (operation, label) => {
  let lastError;

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (!isRateLimitError(error) || attempt === 3) {
        throw error;
      }

      const delay = 1200 * (attempt + 1);
      console.warn(`${label} rate limit, retrying in ${delay}ms`);
      await wait(delay);
    }
  }

  throw lastError;
};

Deno.serve(async (req) => {
  try {
    // Watcher token kontrolü
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') || req.headers.get('X-Watcher-Token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!token || token !== expectedToken) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const base44 = createClientFromRequest(req);
    const base44ServiceRole = base44.asServiceRole;

    let body;
    try {
      body = await req.json();
    } catch (e) {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    
    const { file_name, branch_id } = body;

    if (!file_name) {
      return Response.json({ error: 'file_name gerekli' }, { status: 400 });
    }

    // İsim normalizasyonu: büyük/küçük harf + Türkçe karakter (İ/I/ı) + uzantı (.PDF/.pdf) farklarını yok say
    const normalizeName = (name = '') => String(name)
      .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
      .replace(/\.pdf$/i, '')
      .trim().toLowerCase();

    // Dosya adıyla kaydı bul — şube bazlı (branch_id varsa)
    const filterQuery = { file_name };
    if (branch_id) filterQuery.branch_id = branch_id;

    let records = await withRateLimitRetry(
      () => base44ServiceRole.entities.PolicyRecord.filter(filterQuery),
      'File lookup'
    );

    // Tam eşleşme yoksa: normalize edilmiş isimle tüm kayıtlarda ara
    // (büyük/küçük harf veya Türkçe karakter uyuşmazlığı nedeniyle exact filtre kaçırmış olabilir)
    if (records.length === 0) {
      const target = normalizeName(file_name);
      const branchQuery = branch_id ? { branch_id } : {};
      const candidates = await withRateLimitRetry(
        () => base44ServiceRole.entities.PolicyRecord.list('-created_date', 10000),
        'File fuzzy lookup'
      );
      const branchFiltered = branch_id ? candidates.filter(r => r.branch_id === branch_id) : candidates;
      records = branchFiltered.filter(r => normalizeName(r.file_name) === target);
    }

    if (records.length === 0) {
      return Response.json({ message: 'Kayıt bulunamadı', deleted: false });
    }

    const recordId = records[0].id;

    // İlgili EmailLog kayıtlarını bul ve sil
    const emailLogs = await withRateLimitRetry(
      () => base44ServiceRole.entities.EmailLog.filter({ policy_record_id: recordId }),
      'EmailLog lookup'
    );

    for (const log of emailLogs) {
      await withRateLimitRetry(
        () => base44ServiceRole.entities.EmailLog.delete(log.id),
        'EmailLog delete'
      );
    }

    // PolicyRecord kaydını sil
    await withRateLimitRetry(
      () => base44ServiceRole.entities.PolicyRecord.delete(recordId),
      'File record delete'
    );

    return Response.json({ 
      message: `${file_name} kaydı ve ${emailLogs.length} email logu silindi`, 
      deleted: true,
      record_id: recordId,
      deleted_email_logs: emailLogs.length
    });
  } catch (error) {
    console.error('deleteFileRecord error:', error);
    return Response.json({ error: error.message, details: String(error) }, { status: 500 });
  }
});