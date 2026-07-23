// redeploy touch #2
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const t = Date.now();
  try {
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'working_mode' });
    return Response.json({ ok: true, sr_read_ms: Date.now() - t, value: settings?.[0]?.value ?? null });
  } catch (e) {
    return Response.json({ ok: false, sr_read_ms: Date.now() - t, error: String(e?.message || e) }, { status: 500 });
  }
});