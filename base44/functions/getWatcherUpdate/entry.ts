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
    // Aynı yama src/lib/watcherStartupPatch.js içinde de uygulanır (panelden indirilen dosya).
    const STARTUP_FIND = `    if not watched_folders:
        print("\\n[ERROR] İzlenecek klasör bulunamadı.", flush=True)
        try:
            input("Çıkmak için Enter'a basın...")
        except (EOFError, KeyboardInterrupt):
            pass
        sys.exit(1)`;
    const STARTUP_REPLACE = `    if not watched_folders:
        print("\\n[WARN] İzlenecek klasör bulunamadı. Watcher kapanmayacak; 60 saniye sonra yollar yeniden denenecek.", flush=True)
        print("       Şube ayarlarındaki klasör yollarının bu bilgisayarda gerçekten var olduğundan emin olun.", flush=True)
        sys.stdout.flush()
        time.sleep(60)
        os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve())])`;
    const applyStartupPatch = (text: string) =>
      text.includes(STARTUP_FIND) ? text.replace(STARTUP_FIND, STARTUP_REPLACE) : text;

    const withToken = (text: string) =>
      applyStartupPatch(text).replaceAll('"YONETICI_TOKENI"', JSON.stringify(expectedToken));

    const latestChunks = await base44.asServiceRole.entities.WatcherScriptChunk.filter({}, '-created_date', 1);
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_script_url' });
    const versionSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_version' });
    const scriptUrl = settings[0]?.value;
    const publishedVersion = versionSettings[0]?.value;

    // Yayınlanan sürüm (AppSettings) tek doğru kaynaktır. Parçalar yalnızca aynı
    // sürüme aitse kullanılır: aksi halde bayat parçalar watcher'ı eski betiğe
    // geri düşürüyor ve "izlenecek klasör yok" hatasıyla pencere kapanıyordu.
    const version = publishedVersion || latestChunks[0]?.version;
    const chunkVersion = latestChunks[0]?.version;

    let script = '';

    if (version && chunkVersion === version) {
      const chunks = await base44.asServiceRole.entities.WatcherScriptChunk.filter({ version }, 'index', 200);
      script = (chunks || [])
        .slice()
        .sort((a, b) => (a.index || 0) - (b.index || 0))
        .map((chunk) => chunk.data || '')
        .join('');
    }

    if (!script) {
      // Güncel betik tek dosya olarak public depoda saklanıyor.
      if (!scriptUrl || !version) {
        return Response.json({ error: 'Watcher update is not published yet' }, { status: 404 });
      }
      const scriptResponse = await fetch(scriptUrl, { signal: AbortSignal.timeout(20000) });
      if (!scriptResponse.ok) {
        return Response.json({ error: 'Watcher update file could not be loaded' }, { status: 502 });
      }
      script = withToken((await scriptResponse.text()).replaceAll('__WATCHER_VERSION__', version));
      return new Response(script, {
        headers: {
          'Content-Type': 'text/x-python; charset=utf-8',
          'X-Watcher-Version': version,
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