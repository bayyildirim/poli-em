// createPolicyRecord: pushPdfV10'dan ayrılan follow-up invocation.
// Upload tamamlandıktan sonra watcher bu fonksiyonu çağırır → PolicyRecord.create yapar.
// Böylece upload fonksiyonu yürütme süresi sınırından çok önce tamamlanır, create
// ayrı bir istekte kendi süresi içinde çalışır.
// Retry: max 2 deneme, sabit 500ms. Fresh client (createClientFromRequest) kullanılır.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error) {
  const message = String(error?.response?.data?.message || error?.response?.data?.detail || error?.message || '').toLowerCase();
  return error?.response?.status === 429 || message.includes('rate limit');
}

async function withRateLimitRetry(operation, label) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === 1) throw error;
      console.warn(`${label} rate limit, retrying in 500ms`);
      await wait(500);
    }
  }
  throw lastError;
}

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { file_url, branch_id, branch_name, file_name, folder_path, uploaded_by } = body;

    if (!file_url || !branch_id || !file_name) {
      return Response.json({ error: 'Eksik parametreler: file_url, branch_id, file_name gerekli' }, { status: 400 });
    }

    // Fresh client — create için yeni createClientFromRequest.
    const dummyReq = new Request(req.url, { headers: req.headers });
    const base44 = createClientFromRequest(dummyReq);

    const record = await withRateLimitRetry(
      () => base44.asServiceRole.entities.PolicyRecord.create({
        branch_id,
        branch_name: branch_name || '',
        file_name,
        folder_path: folder_path || '',
        file_url,
        extraction_status: 'pending',
        uploaded_by: uploaded_by || 'watcher-agent',
      }),
      'Policy record create'
    );

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('createPolicyRecord error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});