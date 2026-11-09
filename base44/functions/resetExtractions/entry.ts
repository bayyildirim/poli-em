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
    // Tüm processing ve completed kayıtları pending'e döndür
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({}, null, 10000);
    
    const toReset = records.filter(r => r.extraction_status === 'processing' || r.extraction_status === 'completed');
    
    if (toReset.length === 0) {
      return Response.json({ message: 'Sıfırlanacak kayıt yok', count: 0 });
    }

    // Toplu güncelleme
    for (const record of toReset) {
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        extraction_status: 'pending',
        extraction_error: null
      });
    }

    return Response.json({ 
      success: true, 
      count: toReset.length,
      message: `${toReset.length} kayıt pending state'ine döndürüldü`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});