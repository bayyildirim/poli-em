import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 4) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      await wait(2000 * (attempt + 1));
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me().catch(() => null);
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    console.log('[REVERSE-SYNC ORPHAN] Başlatılıyor...');

    // Sunucudaki TÜM kayıtları çek
    const allRecords = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list(null, 10000)
    );

    console.log(`[REVERSE-SYNC ORPHAN] Sunucuda ${allRecords.length} kayıt`);

    // Disk dosyalarını al — watcher'ın gördüğü aktual dosya listesi
    const diskResp = await withRetry(() =>
      fetch('https://pdf-pulse-track.base44.app/api/functions/getServerFiles', {
        headers: { 'X-Watcher-Token': Deno.env.get('AGENT_SECRET_TOKEN') },
        timeout: 60000
      }).then(r => r.json())
    ).catch(e => {
      console.warn('[REVERSE-SYNC ORPHAN] Disk listesi alınamadı:', e.message);
      return { files_with_folders: [] };
    });

    const diskFiles = diskResp.files_with_folders || [];
    const diskFileNamesNorm = new Set(
      diskFiles.map(f => String(f.name || '').trim().toUpperCase()).filter(Boolean)
    );

    console.log(`[REVERSE-SYNC ORPHAN] Diskte ${diskFileNamesNorm.size} dosya`);
    console.log(`[REVERSE-SYNC ORPHAN] Fark: ${allRecords.length - diskFileNamesNorm.size} dosya`);

    // Orphan kayıtları bul: sunucuda var ama diskte yok
    const orphanRecords = allRecords.filter(r => {
      if (!r.file_name) return false;
      const normalized = String(r.file_name).trim().toUpperCase();
      return !diskFileNamesNorm.has(normalized);
    });

    console.log(`[REVERSE-SYNC ORPHAN] ${orphanRecords.length} orphan kayıt bulundu`);

    if (orphanRecords.length > 0) {
      console.log('[REVERSE-SYNC ORPHAN] Orphan dosyalar:');
      orphanRecords.slice(0, 30).forEach(r => {
        console.log(`  🗑️  ${r.file_name} | Şube: ${r.branch_name} | Klasör: ${r.folder_path}`);
      });
      if (orphanRecords.length > 30) {
        console.log(`  ... ve ${orphanRecords.length - 30} dosya daha`);
      }
    }

    // Orphan kayıtları sil
    let deletedCount = 0;
    const details = [];

    for (const record of orphanRecords) {
      try {
        await withRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.delete(record.id)
        );
        console.log(`[OK] Silindi: ${record.file_name}`);
        deletedCount++;
        details.push(`${record.file_name}`);
        await wait(150);
      } catch (e) {
        console.warn(`[WARN] Silinemedi: ${record.id}`, e.message);
      }
    }

    console.log(`[REVERSE-SYNC ORPHAN] Tamamlandı: ${deletedCount}/${orphanRecords.length} silindi`);

    return Response.json({
      success: true,
      deleted: deletedCount,
      orphan_count: orphanRecords.length,
      server_records: allRecords.length,
      disk_files: diskFileNamesNorm.size,
      details
    });
  } catch (error) {
    console.error('[REVERSE-SYNC ORPHAN] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});