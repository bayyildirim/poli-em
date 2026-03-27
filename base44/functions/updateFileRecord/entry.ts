import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { old_file_name, new_file_name } = await req.json();

    if (!old_file_name || !new_file_name) {
      return Response.json({ error: 'old_file_name ve new_file_name gerekli' }, { status: 400 });
    }

    // Eski dosya adıyla kaydı bul
    const records = await base44.entities.PolicyRecord.filter({ file_name: old_file_name });

    if (records.length === 0) {
      return Response.json({ message: 'Eski kayıt bulunamadı', updated: false });
    }

    // Kaydı güncelle
    await base44.entities.PolicyRecord.update(records[0].id, { file_name: new_file_name });

    return Response.json({ 
      message: `${old_file_name} → ${new_file_name} güncellendi`, 
      updated: true,
      record_id: records[0].id
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});