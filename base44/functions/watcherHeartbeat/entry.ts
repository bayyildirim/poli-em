import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const token = req.headers.get('X-Watcher-Token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!token || token !== expectedToken) {
      console.log(`[HEARTBEAT AUTH] Token mismatch - received: ${token?.substring(0, 20)}... expected: ${expectedToken?.substring(0, 20)}...`);
      return Response.json({ error: 'Unauthorized - token mismatch' }, { status: 401 });
    }

    const body = await req.json();
    const { watcher_id, version, watched_folders } = body;

    if (!watcher_id) {
      return Response.json({ error: 'watcher_id is required' }, { status: 400 });
    }

    const now = new Date().toISOString();

    // Get app ID from env
    const appId = Deno.env.get('BASE44_APP_ID');
    
    // Create service role client directly (watcher is not authenticated user)
    const { createServiceClient } = await import('npm:@base44/sdk@0.8.23');
    const base44 = createServiceClient(appId);

    // Check if heartbeat record exists for this watcher
    const existing = await base44.entities.WatcherHeartbeat.filter({ watcher_id });

    if (existing.length > 0) {
      await base44.entities.WatcherHeartbeat.update(existing[0].id, {
        last_heartbeat: now,
        version: version || '',
        watched_folders: watched_folders || 0,
        status: 'online'
      });
    } else {
      await base44.entities.WatcherHeartbeat.create({
        watcher_id,
        last_heartbeat: now,
        version: version || '',
        watched_folders: watched_folders || 0,
        status: 'online'
      });
    }

    return Response.json({ success: true, timestamp: now });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});