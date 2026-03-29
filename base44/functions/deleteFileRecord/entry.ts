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
    
    const { file_name } = body;

    if (!file_name) {
      return Response.json({ error: 'file_name gerekli' }, { status: 400 });
    }

    // Dosya adıyla kaydı bul
    const records = await withRateLimitRetry(
      () => base44ServiceRole.entities.PolicyRecord.filter({ file_name }),
      'File lookup'
    );

    if (records.length === 0) {
      return Response.json({ message: 'Kayıt bulunamadı', deleted: false });
    }

    // Kaydı sil
    if (records[0].is_approved_template) {
      return Response.json({ message: `Referans şablonu olduğu için ${file_name} kaydı silinmedi.`, deleted: false });
    }

    await withRateLimitRetry(
      () => base44ServiceRole.entities.PolicyRecord.delete(records[0].id),
      'File record delete'
    );

    return Response.json({ 
      message: `${file_name} kaydı silindi`, 
      deleted: true,
      record_id: records[0].id
    });
  } catch (error) {
    console.error('deleteFileRecord error:', error);
    return Response.json({ error: error.message, details: String(error) }, { status: 500 });
  }
});