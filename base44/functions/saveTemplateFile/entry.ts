import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (fn, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = String(error?.message || '').toLowerCase();
      if (error?.status === 429 || msg.includes('rate limit') || msg.includes('too many requests')) {
        console.error(`[saveTemplateFile] Rate limit hit, attempt ${attempt + 1}/${maxAttempts}, waiting...`);
        await wait(3000 * (attempt + 1) + Math.random() * 2000);
        continue;
      }
      throw error;
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { record_id } = await req.json();
    if (!record_id) {
      return Response.json({ error: 'record_id gerekli' }, { status: 400 });
    }

    const records = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1));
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
    const file = new File([blob], `template_${record.id}.pdf`, { type: 'application/pdf' });

    // Base44 UploadFile entegrasyonu ile kalıcı olarak kaydet (retry ile)
    const uploadRes = await withRetry(() => base44.asServiceRole.integrations.Core.UploadFile({ file }));

    if (uploadRes && uploadRes.file_url) {
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
        template_file_url: uploadRes.file_url
      }));
      return Response.json({ success: true, template_file_url: uploadRes.file_url });
    }

    return Response.json({ error: 'Dosya yükleme işlemi başarısız' }, { status: 500 });
  } catch (error) {
    console.error('saveTemplateFile error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});