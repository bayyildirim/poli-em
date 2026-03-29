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

    // Toplu güncelleme - rate limit kaçınmak için sıralı işleme
    const batchSize = 5;
    for (let i = 0; i < toStop.length; i += batchSize) {
      const batch = toStop.slice(i, i + batchSize);
      for (const record of batch) {
        try {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            extraction_status: 'failed',
            extraction_error: 'Kullanıcı tarafından durduruldu'
          });
        } catch (e) {
          console.error(`Update failed for ${record.id}:`, e.message);
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      await new Promise(resolve => setTimeout(resolve, 1000)); // Batch arası bekleme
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