import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { createHash } from 'node:crypto';

const computeHash = (content) => {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const scriptUrl = body.script_url;
    if (!scriptUrl) {
      return Response.json({ error: 'script_url gerekli' }, { status: 400 });
    }
    const scriptResponse = await fetch(scriptUrl);
    if (!scriptResponse.ok) {
      return Response.json({ error: 'Watcher dosyası indirilemedi' }, { status: 400 });
    }
    const scriptContent = await scriptResponse.text();
    if (!scriptContent.startsWith('#!/usr/bin/env python3')) {
      return Response.json({ error: 'Geçersiz watcher dosyası' }, { status: 400 });
    }

    // Mevcut hash'i AppSettings'ten al
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ 
      key: 'watcher_script_hash' 
    });
    const currentSetting = settings[0];
    const storedHash = currentSetting?.value || '';

    // Yeni hash'i hesapla
    const newHash = computeHash(scriptContent);

    // Büyük script içeriğini ayar alanında tutmak yerine yüklenen dosyanın bağlantısını yayınla.
    const urlSettings = await base44.asServiceRole.entities.AppSettings.filter({
      key: 'watcher_script_url'
    });
    if (urlSettings[0]) {
      await base44.asServiceRole.entities.AppSettings.update(urlSettings[0].id, { value: scriptUrl });
    } else {
      await base44.asServiceRole.entities.AppSettings.create({ key: 'watcher_script_url', value: scriptUrl });
    }

    const syncChunks = async (targetVersion) => {
      const CHUNK_SIZE = 3500;
      const chunks = [];
      for (let i = 0; i < scriptContent.length; i += CHUNK_SIZE) {
        chunks.push({
          version: targetVersion,
          index: Math.floor(i / CHUNK_SIZE),
          data: scriptContent.slice(i, i + CHUNK_SIZE),
        });
      }
      await base44.asServiceRole.entities.WatcherScriptChunk.deleteMany({ version: { $exists: true } });
      await base44.asServiceRole.entities.WatcherScriptChunk.bulkCreate(chunks);
    };

    // Mevcut version'u al
    const versionSettings = await base44.asServiceRole.entities.AppSettings.filter({ 
      key: 'watcher_version' 
    });
    const versionSetting = versionSettings[0];
    const currentVersion = versionSetting?.value || 'watcher-v2026.04.20-1';

    // Hash değişmişse version increment et
    if (newHash !== storedHash) {
      console.log(`[WATCHER-VERSION] Script hash değişti (eski: ${storedHash.slice(0, 8)}, yeni: ${newHash.slice(0, 8)})`);

      // Version string'ından sayıyı çıkar
      const match = currentVersion.match(/-(\d+)$/);
      const currentNum = match ? parseInt(match[1], 10) : 1;
      const newNum = currentNum + 1;
      const newVersion = currentVersion.replace(/-\d+$/, `-${newNum}`);

      console.log(`[WATCHER-VERSION] Version güncelleniyor: ${currentVersion} → ${newVersion}`);

      // Version ve hash'i güncelle
      if (versionSetting) {
        await base44.asServiceRole.entities.AppSettings.update(versionSetting.id, { 
          value: newVersion 
        });
      } else {
        await base44.asServiceRole.entities.AppSettings.create({ 
          key: 'watcher_version',
          value: newVersion 
        });
      }

      if (currentSetting) {
        await base44.asServiceRole.entities.AppSettings.update(currentSetting.id, { 
          value: newHash 
        });
      } else {
        await base44.asServiceRole.entities.AppSettings.create({ 
          key: 'watcher_script_hash',
          value: newHash 
        });
      }

      await syncChunks(newVersion);

      return Response.json({ 
        success: true, 
        version_updated: true,
        old_version: currentVersion,
        new_version: newVersion,
        script_hash: newHash 
      });
    }

    const latestChunk = await base44.asServiceRole.entities.WatcherScriptChunk.filter({}, '-created_date', 1);
    if (latestChunk[0]?.version !== currentVersion) {
      await syncChunks(currentVersion);
    }

    return Response.json({ 
      success: true, 
      version_updated: false,
      current_version: currentVersion,
      script_hash: newHash 
    });

  } catch (error) {
    console.error('[WATCHER-VERSION] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});