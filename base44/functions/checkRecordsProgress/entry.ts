import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
  if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  try {
    let tempRecords = 0;
    let skip = 0;
    while (true) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list(null, 1000, skip);
      if (batch.length === 0) break;
      batch.forEach(r => {
        if (r.used_template_number && r.used_template_number.startsWith('TEMP-')) {
          tempRecords++;
        }
      });
      skip += 1000;
    }

    return Response.json({ 
        temp_records_left: tempRecords
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});