import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
  }

  try {
    const records = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);

    if (records.length === 0) {
      return Response.json({ message: 'Silinecek kayıt bulunamadı', count: 0 });
    }

    let deletedCount = 0;
    let failedCount = 0;

    for (const record of records) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
        deletedCount++;
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (e) {
        console.error(`Record ${record.id} silinirken hata:`, e.message);
        failedCount++;
      }
    }

    return Response.json({ 
      success: true, 
      deleted: deletedCount,
      failed: failedCount,
      message: `${deletedCount} kayıt silindi, ${failedCount} başarısız`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});