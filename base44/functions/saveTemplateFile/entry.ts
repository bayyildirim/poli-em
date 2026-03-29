import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { record_id } = await req.json();
    if (!record_id) {
      return Response.json({ error: 'record_id gerekli' }, { status: 400 });
    }

    const records = await base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1);
    const record = records[0];

    if (!record || !record.file_url) {
      return Response.json({ error: 'Kayıt veya dosya bulunamadı' }, { status: 404 });
    }

    // Orijinal PDF dosyasını indir
    const fileResponse = await fetch(record.file_url);
    if (!fileResponse.ok) {
      return Response.json({ error: 'Orijinal dosya indirilemedi' }, { status: 400 });
    }

    const blob = await fileResponse.blob();
    // Kalıcı depolamaya yüklenecek File nesnesini oluştur
    const file = new File([blob], `template_${record.id}.pdf`, { type: 'application/pdf' });

    // Base44 UploadFile entegrasyonu ile kalıcı olarak kaydet
    const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file });

    if (uploadRes && uploadRes.file_url) {
      // Başarılıysa PolicyRecord'u kalıcı URL ile güncelle
      await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        template_file_url: uploadRes.file_url
      });
      return Response.json({ success: true, template_file_url: uploadRes.file_url });
    }

    return Response.json({ error: 'Dosya yükleme işlemi başarısız' }, { status: 500 });
  } catch (error) {
    console.error('saveTemplateFile error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});