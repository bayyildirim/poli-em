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
    const records = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);
    
    if (records.length === 0) {
      return Response.json({ message: 'Temizlenecek kayıt yok', count: 0 });
    }

    const batchSize = 50;
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      await Promise.all(batch.map(record =>
        base44.asServiceRole.entities.PolicyRecord.update(record.id, {
          policy_type_id: null,
          policy_type_name: null
        }).catch(e => console.error(`Update failed for ${record.id}:`, e.message))
      ));
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    return Response.json({ 
      success: true, 
      count: records.length,
      message: `${records.length} kaydın type bilgileri temizlendi`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});