import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Watcher betiğinin güncel sürümünü döndürür. Betik, platform dosya yükleme servisi
// büyük dosyada zaman aşımına düştüğü için WatcherScriptChunk kayıtlarında parçalı saklanır.
// Güncel sürüm, en son yazılan parçanın version alanından okunur.
Deno.serve(async (req) => {
  try {
    const incomingToken = req.headers.get('x-watcher-token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!expectedToken || !incomingToken || incomingToken.trim() !== expectedToken.trim()) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const base44 = createClientFromRequest(req);

    // Ajan anahtarı betiğe sunucuda gömülür: indirilen/güncellenen her kopya
    // agent_token.txt olmadan da yetki sahibi olur. Depolanan betikte yalnızca
    // yer tutucu bulunur, anahtar istemciye yalnızca doğru token ile verilir.
    const withToken = (text: string) =>
      text.replaceAll('"YONETICI_TOKENI"', JSON.stringify(expectedToken));

    const latestChunks = await base44.asServiceRole.entities.WatcherScriptChunk.filter({}, '-created_date', 1);
    const version = latestChunks[0]?.version;

    let script = '';

    if (version) {
      const chunks = await base44.asServiceRole.entities.WatcherScriptChunk.filter({ version }, 'index', 200);
      script = (chunks || [])
        .slice()
        .sort((a, b) => (a.index || 0) - (b.index || 0))
        .map((chunk) => chunk.data || '')
        .join('');
    }

    if (!script) {
      // Eski yöntem: betik tek dosya olarak public depoda saklanıyordu.
      const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_script_url' });
      const versionSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_version' });
      const scriptUrl = settings[0]?.value;
      const fileVersion = versionSettings[0]?.value;
      if (!scriptUrl || !fileVersion) {
        return Response.json({ error: 'Watcher update is not published yet' }, { status: 404 });
      }
      const scriptResponse = await fetch(scriptUrl, { signal: AbortSignal.timeout(20000) });
      if (!scriptResponse.ok) {
        return Response.json({ error: 'Watcher update file could not be loaded' }, { status: 502 });
      }
      script = withToken((await scriptResponse.text()).replaceAll('__WATCHER_VERSION__', fileVersion));
      return new Response(script, {
        headers: {
          'Content-Type': 'text/x-python; charset=utf-8',
          'X-Watcher-Version': fileVersion,
          'Cache-Control': 'no-store'
        }
      });
    }

    return new Response(withToken(script.replaceAll('__WATCHER_VERSION__', version)), {
      headers: {
        'Content-Type': 'text/x-python; charset=utf-8',
        'X-Watcher-Version': version,
        'Cache-Control': 'no-store'
      }
    });
  } catch (error) {
    console.error('getWatcherUpdate error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});