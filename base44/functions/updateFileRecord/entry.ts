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

    let base44;
    try {
      base44 = createClientFromRequest(req);
    } catch {
      // Auth hatası durumunda service role kullan
      base44 = createClientFromRequest(req);
    }
    const base44ServiceRole = base44.asServiceRole;

    let body;
    try {
      body = await req.json();
    } catch (e) {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    
    const { old_file_name, new_file_name, branch_id } = body;

    if (!old_file_name || !new_file_name) {
      return Response.json({ error: 'old_file_name ve new_file_name gerekli' }, { status: 400 });
    }

    // Eski dosya adıyla kaydı bul — şube bazlı (branch_id varsa)
    const filterQuery = { file_name: old_file_name };
    if (branch_id) filterQuery.branch_id = branch_id;
    
    const records = await withRateLimitRetry(
      () => base44ServiceRole.entities.PolicyRecord.filter(filterQuery),
      'File lookup'
    );

    if (records.length === 0) {
      return Response.json({ message: 'Eski kayıt bulunamadı', updated: false });
    }

    // Kaydı güncelle
    await withRateLimitRetry(
      () => base44ServiceRole.entities.PolicyRecord.update(records[0].id, { file_name: new_file_name }),
      'File record update'
    );

    return Response.json({ 
      message: `${old_file_name} → ${new_file_name} güncellendi`, 
      updated: true,
      record_id: records[0].id
    });
  } catch (error) {
    console.error('updateFileRecord error:', error);
    return Response.json({ error: error.message, details: String(error) }, { status: 500 });
  }
});