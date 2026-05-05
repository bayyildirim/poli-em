import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') || req.headers.get('X-Watcher-Token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (!token || token !== expectedToken) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const base44 = createClientFromRequest(req);
    const body = await req.json();

    const { event_type, file_name, old_file_name, folder_path, branch_id, branch_name, watcher_id } = body;

    if (!event_type || !file_name) {
      return Response.json({ error: 'event_type and file_name required' }, { status: 400 });
    }

    await base44.asServiceRole.entities.FileChangeLog.create({
      event_type,
      file_name,
      old_file_name: old_file_name || null,
      folder_path: folder_path || null,
      branch_id: branch_id || null,
      branch_name: branch_name || null,
      watcher_id: watcher_id || null,
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('logFileChange error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});