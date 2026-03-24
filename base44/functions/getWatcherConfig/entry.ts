import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const branches = await base44.entities.Branch.list();
    
    const config = {
      appId: Deno.env.get('BASE44_APP_ID'),
      agentToken: Deno.env.get('AGENT_SECRET_TOKEN'),
      branches: branches.map(b => ({
        id: b.id,
        name: b.name,
        code: b.code,
        folder_paths: b.folder_paths || []
      }))
    };

    return Response.json(config);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});