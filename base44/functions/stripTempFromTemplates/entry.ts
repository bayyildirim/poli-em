import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function retry(fn, maxRetries = 5, initialDelay = 1000) {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      return await fn();
    } catch (e) {
      if (e?.response?.status === 429 || e?.status === 429) {
        attempt++;
        const delay = initialDelay * Math.pow(2, attempt) + Math.random() * 1000;
        await wait(delay);
      } else {
        throw e;
      }
    }
  }
  throw new Error("Rate limit exceeded after retries");
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
  if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  try {
    let updatedTemplates = 0;
    let updatedRecords = 0;

    // 1. Update Templates
    let skipT = 0;
    while (true) {
      const batch = await retry(() => base44.asServiceRole.entities.PolicyTemplate.list(null, 1000, skipT));
      if (batch.length === 0) break;
      for (const t of batch) {
        if (t.template_number?.startsWith('TEMP-')) {
          const newNum = t.template_number.replace('TEMP-', '');
          await retry(() => base44.asServiceRole.entities.PolicyTemplate.update(t.id, { template_number: newNum }));
          updatedTemplates++;
          await wait(300);
        }
      }
      skipT += 1000;
    }

    // 2. Update Policy Records
    let skipR = 0;
    while (true) {
      const batch = await retry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 1000, skipR));
      if (batch.length === 0) break;
      for (const r of batch) {
        if (r.used_template_number?.startsWith('TEMP-')) {
          const newNum = r.used_template_number.replace('TEMP-', '');
          await retry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, { used_template_number: newNum }));
          updatedRecords++;
          await wait(300);
        }
      }
      skipR += 1000;
    }

    return Response.json({ success: true, updated: updatedTemplates, updatedRecords });

  } catch (error) {
    console.error(error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});