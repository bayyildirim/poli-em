import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { file_name } = await req.json();

    if (!file_name) {
      return Response.json({ error: 'file_name gerekli' }, { status: 400 });
    }

    // Dosya adıyla kaydı bul
    const records = await base44.entities.PolicyRecord.filter({ file_name });

    if (records.length === 0) {
      return Response.json({ message: 'Kayıt bulunamadı', deleted: false });
    }

    // Kaydı sil
    await base44.entities.PolicyRecord.delete(records[0].id);

    return Response.json({ 
      message: `${file_name} kaydı silindi`, 
      deleted: true,
      record_id: records[0].id
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});