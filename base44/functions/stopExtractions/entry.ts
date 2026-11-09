import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({}, null, 10000);
    const toStop = records.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing');

    if (toStop.length === 0) {
      return Response.json({ message: 'Durdurulacak extraction yok', count: 0 });
    }

    let stopped = 0;
    let failed = 0;

    for (const record of toStop) {
      let success = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            extraction_status: 'failed',
            extraction_error: 'Kullanıcı tarafından durduruldu'
          });
          success = true;
          break;
        } catch (e) {
          const waitMs = 2000 * (attempt + 1);
          console.log(`Attempt ${attempt + 1} failed for ${record.id}, waiting ${waitMs}ms...`);
          await new Promise(resolve => setTimeout(resolve, waitMs));
        }
      }
      if (success) {
        stopped++;
      } else {
        failed++;
        console.error(`Could not stop record ${record.id} after 5 attempts`);
      }
      // Her kayıt arası 3 saniye bekle
      await new Promise(resolve => setTimeout(resolve, 3000));
    }

    return Response.json({
      success: true,
      stopped,
      failed,
      message: `${stopped} extraction durduruldu, ${failed} başarısız`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});