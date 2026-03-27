Deno.serve(async (req) => {
  try {
    const token = req.headers.get('X-Watcher-Token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!token || token !== expectedToken) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { watcher_id, version, watched_folders } = body;

    if (!watcher_id) {
      return Response.json({ error: 'watcher_id is required' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const appId = Deno.env.get('BASE44_APP_ID');
    const apiBaseUrl = 'https://api.base44.app';

    // Check if heartbeat record exists via API call
    const filterRes = await fetch(
      `${apiBaseUrl}/apps/${appId}/entities/WatcherHeartbeat/filter?watcher_id=${encodeURIComponent(watcher_id)}`,
      {
        headers: { 'X-Watcher-Token': token }
      }
    );

    const existing = filterRes.ok ? await filterRes.json() : [];

    if (existing.length > 0) {
      await fetch(
        `${apiBaseUrl}/apps/${appId}/entities/WatcherHeartbeat/${existing[0].id}`,
        {
          method: 'PATCH',
          headers: { 
            'X-Watcher-Token': token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            last_heartbeat: now,
            version: version || '',
            watched_folders: watched_folders || 0,
            status: 'online'
          })
        }
      );
    } else {
      await fetch(
        `${apiBaseUrl}/apps/${appId}/entities/WatcherHeartbeat`,
        {
          method: 'POST',
          headers: { 
            'X-Watcher-Token': token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            watcher_id,
            last_heartbeat: now,
            version: version || '',
            watched_folders: watched_folders || 0,
            status: 'online'
          })
        }
      );
    }

    return Response.json({ success: true, timestamp: now });
  } catch (error) {
    console.error('Heartbeat error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});