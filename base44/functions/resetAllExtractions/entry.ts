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
    // Tüm PolicyRecord'ları getir
    const records = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);
    
    if (records.length === 0) {
      return Response.json({ message: 'Sıfırlanacak kayıt yok', count: 0 });
    }

    // Sıralı işleme ile rate limit kaçınma
    const batchSize = 5;
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      for (const record of batch) {
        try {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            extracted_data: {},
            extraction_status: 'pending',
            extraction_error: null,
            rerun_batch_id: null,
            policy_type_id: null,
            policy_type_name: null
          });
        } catch (e) {
          console.error(`Update failed for ${record.id}:`, e.message);
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    return Response.json({ 
      success: true, 
      count: records.length,
      message: `${records.length} kayıt sıfırlandı ve yeniden işlemeye hazırlandı`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});