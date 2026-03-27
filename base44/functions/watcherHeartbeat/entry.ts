import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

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

    const base44 = createClientFromRequest(req);
    const now = new Date().toISOString();

    // Check if heartbeat record exists
    const existing = await base44.asServiceRole.entities.WatcherHeartbeat.filter({ watcher_id });

    if (existing.length > 0) {
      // Update existing record
      await base44.asServiceRole.entities.WatcherHeartbeat.update(existing[0].id, {
        last_heartbeat: now,
        version: version || 'unknown',
        watched_folders: watched_folders || 0,
        status: 'online'
      });
    } else {
      // Create new record
      await base44.asServiceRole.entities.WatcherHeartbeat.create({
        watcher_id,
        last_heartbeat: now,
        version: version || 'unknown',
        watched_folders: watched_folders || 0,
        status: 'online'
      });
    }

    console.log('[HEARTBEAT_RECEIVED]', watcher_id, 'at', now);
    return Response.json({ success: true, timestamp: now });
  } catch (error) {
    console.error('Heartbeat error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});