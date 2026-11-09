import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const isRetryable = error?.status === 429 || error?.status === 500 || error?.status === 502 || error?.status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      const delay = 2000 * (attempt + 1);
      console.warn(`Attempt ${attempt + 1} failed, retrying in ${delay}ms...`);
      await wait(delay);
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  try {
    const body = req.method === 'GET' ? null : await req.json().catch(() => null);
    // Token yalnızca başlıktan veya POST gövdesinden kabul edilir (URL sorgu parametresi loglara sızar)
    const agentToken = req.headers.get('x-watcher-token') || body?.agent_token;
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!expectedToken) {
      return Response.json({ error: 'AGENT_SECRET_TOKEN missing' }, { status: 500 });
    }

    if (!agentToken) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const normalizedAgentToken = agentToken.trim();
    const normalizedExpectedToken = expectedToken.trim();

    if (normalizedAgentToken !== normalizedExpectedToken) {
      console.error('getWatcherConfig token mismatch');
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Token auth geçti, dummy request ile SDK client oluştur
    const dummyReq = new Request(req.url, { headers: req.headers });
    const base44 = createClientFromRequest(dummyReq);
    
    // asServiceRole ile istekleri yap - auth'e ihtiyaç yok
    const activeBranches = await withRetry(() => 
      base44.asServiceRole.entities.Branch.filter({ is_active: true })
    );

    // Veritabanından güncel watcher versiyonunu çek
    let latestVersion = "watcher-v2026.04.13-3";
    try {
      const settings = await withRetry(() =>
        base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_version' })
      );
      if (settings && settings.length > 0 && settings[0].value) {
        latestVersion = settings[0].value;
      }
    } catch (e) {
      console.warn('AppSettings watcher_version okunamadı, varsayılan kullanılıyor:', e.message);
    }

    // Sadece "watcher" modundaki şubeleri izle (manuel modundakileri watcher'a gönderme)
    const watcherBranches = activeBranches.filter(b => (b.processing_mode || 'watcher') === 'watcher');

    const config = {
      latest_version: latestVersion,
      branches: watcherBranches.map(b => ({
        id: b.id,
        name: b.name,
        code: b.code,
        folder_paths: b.folder_paths || []
      }))
    };

    return Response.json(config);
  } catch (error) {
    console.error('getWatcherConfig error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});