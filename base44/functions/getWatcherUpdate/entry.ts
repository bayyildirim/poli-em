import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

Deno.serve(async (req) => {
  try {
    const incomingToken = req.headers.get('x-watcher-token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!expectedToken || !incomingToken || incomingToken.trim() !== expectedToken.trim()) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const base44 = createClientFromRequest(req);
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_script_url' });
    const versionSettings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_version' });
    const scriptUrl = settings[0]?.value;
    const version = versionSettings[0]?.value;

    if (!scriptUrl || !version) {
      return Response.json({ error: 'Watcher update is not published yet' }, { status: 404 });
    }
    const scriptResponse = await fetch(scriptUrl);
    if (!scriptResponse.ok) {
      return Response.json({ error: 'Watcher update file could not be loaded' }, { status: 502 });
    }
    const script = await scriptResponse.text();

    return new Response(script.replaceAll('__WATCHER_VERSION__', version), {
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