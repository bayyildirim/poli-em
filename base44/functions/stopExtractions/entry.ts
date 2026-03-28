import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Tüm pending ve processing kayıtları completed yap (sistem onları işlemeyecek)
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({}, null, 10000);
    
    const toStop = records.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing');
    
    if (toStop.length === 0) {
      return Response.json({ message: 'Durdurulacak extraction yok', count: 0 });
    }

    for (const record of toStop) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'completed',
        extraction_error: 'Kullanıcı tarafından durduruldu'
      });
    }

    return Response.json({ 
      success: true, 
      count: toStop.length,
      message: `${toStop.length} extraction durduruldu`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});