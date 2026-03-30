import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 3) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (error?.status !== 429 || attempt === maxAttempts - 1) throw error;
      await wait(1000 * (attempt + 1));
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  try {
    // Agent token ile erişim (Python script için)
    const agentToken = req.headers.get('x-watcher-token');
    const expectedToken = Deno.env.get('AGENT_SECRET_TOKEN');

    if (agentToken && expectedToken && agentToken === expectedToken) {
      // Agent erişimi — service role ile sadece aktif şubeleri çek
      const base44 = createClientFromRequest(req);
      const branches = await withRetry(() => base44.asServiceRole.entities.Branch.list());

      const activeBranches = branches.filter(b => b.is_active !== false);

      const config = {
        appId: Deno.env.get('BASE44_APP_ID'),
        agentToken: expectedToken,
        branches: activeBranches.map(b => ({
          id: b.id,
          name: b.name,
          code: b.code,
          folder_paths: b.folder_paths || []
        }))
      };

      return Response.json(config);
    }

    // Normal kullanıcı erişimi
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const branches = await withRetry(() => base44.entities.Branch.list());
    const activeBranches = branches.filter(b => b.is_active !== false);

    const config = {
      appId: Deno.env.get('BASE44_APP_ID'),
      agentToken: expectedToken,
      branches: activeBranches.map(b => ({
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