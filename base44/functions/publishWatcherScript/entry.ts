import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Watcher betiğinin yeni sürümünü yayınlar: dosyayı public depoya yükler ve
// watcher_script_url / watcher_version ayarlarını günceller (watcher'lar kendini otomatik günceller).
Deno.serve(async (req) => {
  try {
    const body = await req.json().catch(() => ({}));
    const token = Deno.env.get('AGENT_SECRET_TOKEN');
    const secretOk = !!token && body?.internal_secret === token;

    const base44 = createClientFromRequest(req);
    if (!secretOk) {
      const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
      if (user?.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const version = String(body?.version || '').trim();
    if (!version) return Response.json({ error: 'version gerekli' }, { status: 400 });

    // script: tam dosya içeriği. edits: [[eskiMetin, yeniMetin], ...] — mevcut yayındaki
    // betiğe uygulanacak değişiklikler (büyük dosyayı tekrar göndermek gerekmez).
    let script = body?.script;
    if (typeof script !== 'string') {
      const edits = Array.isArray(body?.edits) ? body.edits : null;
      if (!edits || edits.length === 0) return Response.json({ error: 'script veya edits gerekli' }, { status: 400 });
      const current = await base44.asServiceRole.entities.AppSettings.filter({ key: 'watcher_script_url' });
      const currentUrl = current[0]?.value;
      if (!currentUrl) return Response.json({ error: 'Mevcut betik bulunamadı' }, { status: 404 });
      const res = await fetch(currentUrl, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) return Response.json({ error: 'Mevcut betik indirilemedi' }, { status: 502 });
      script = await res.text();
      for (let i = 0; i < edits.length; i += 1) {
        const [oldText, newText] = edits[i];
        const occurrences = script.split(oldText).length - 1;
        if (occurrences !== 1) {
          return Response.json({ error: `Düzenleme ${i + 1}: ${occurrences} eşleşme bulundu` }, { status: 400 });
        }
        script = script.replace(oldText, newText);
      }
    }

    if (!script.startsWith('#!/usr/bin/env python3')) {
      return Response.json({ error: 'Geçersiz betik içeriği' }, { status: 400 });
    }

    const bytes = new TextEncoder().encode(script);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);

    if (body?.dry_run) {
      return Response.json({ success: true, dry_run: true, size: bytes.length, hash });
    }

    const file = new File([bytes], 'watcher.py', { type: 'text/x-python' });
    let upload;
    try {
      upload = await base44.asServiceRole.integrations.Core.UploadPublicFile({ file });
    } catch (uploadError) {
      return Response.json({ error: 'Yükleme hatası: ' + uploadError.message, size: bytes.length }, { status: 502 });
    }
    if (!upload?.file_url) return Response.json({ error: 'Dosya yüklenemedi', size: bytes.length }, { status: 500 });
    if (body?.url_only) return Response.json({ success: true, url_only: true, file_url: upload.file_url, size: bytes.length });

    const settings = await base44.asServiceRole.entities.AppSettings.filter({});
    const wanted = {
      watcher_script_url: upload.file_url,
      watcher_version: version,
      watcher_latest_version: version,
      watcher_script_hash: hash,
    };

    for (const [key, value] of Object.entries(wanted)) {
      const existing = settings.find((s) => s.key === key);
      if (existing) {
        await base44.asServiceRole.entities.AppSettings.update(existing.id, { value });
      } else {
        await base44.asServiceRole.entities.AppSettings.create({ key, value });
      }
    }

    return Response.json({ success: true, file_url: upload.file_url, version, hash, size: bytes.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});