import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const ok = !!base44;
  return Response.json({ ok, ts: Date.now() });
});