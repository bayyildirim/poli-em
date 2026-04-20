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
    // Admin veya internal (scheduled) çağrısı kontrolü
    const user = await base44.auth.me().catch(() => null);
    const isScheduled = !user; // Scheduled automation'dan gelince user yoktur

    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    console.log('[REVERSE-SYNC] Başlatılıyor...');

    // Aktif şubeleri ve klasörlerini çek
    const branches = await withRetry(() =>
      base44.asServiceRole.entities.Branch.filter({ is_active: true })
    );

    if (!branches || branches.length === 0) {
      return Response.json({ success: true, message: 'Aktif şube yok', deleted: 0 });
    }

    // Sunucudaki tüm kayıtları çek
    const allRecords = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list(null, 10000)
    );

    console.log(`[REVERSE-SYNC] Sunucuda ${allRecords.length} kayıt var`);

    // Şube klasör yollarını düz liste yap
    const watchedFolders = [];
    for (const branch of branches) {
      for (const folderPath of (branch.folder_paths || [])) {
        watchedFolders.push({ folderPath, branchId: branch.id, branchName: branch.name });
      }
    }

    if (watchedFolders.length === 0) {
      return Response.json({ success: true, message: 'İzlenen klasör yok', deleted: 0 });
    }

    // Watcher üzerinden diskteki dosya listesini al
    // getServerFiles sadece DB kayıtlarını döndürür, disk kontrolü için watcher'a ihtiyaç var.
    // Bu fonksiyon: DB'deki kayıtları watcher'ın son gönderdiği heartbeat + FileChangeLog ile çapraz kontrol eder.

    // Son 30 dakika içinde "deleted" veya "renamed" event olan dosyaları bul
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const recentChangeLogs = await withRetry(() =>
      base44.asServiceRole.entities.FileChangeLog.filter({}, '-created_date', 500)
    );

    // Son 30 dakika içindeki silme/rename eventleri
    const recentDeletes = recentChangeLogs.filter(log => {
      if (!log.created_date) return false;
      if (!['deleted', 'renamed'].includes(log.event_type)) return false;
      return new Date(log.created_date) >= new Date(thirtyMinutesAgo);
    });

    console.log(`[REVERSE-SYNC] Son 30 dakikada ${recentDeletes.length} silme/rename eventi`);

    let deletedCount = 0;
    const details = [];

    for (const logEntry of recentDeletes) {
      const deletedFileName = (logEntry.file_name || '').trim().toUpperCase();
      if (!deletedFileName) continue;

      // Bu dosya adına sahip kayıt hala DB'de var mı?
      const orphanRecord = allRecords.find(r =>
        r.file_name && r.file_name.trim().toUpperCase() === deletedFileName
      );

      if (!orphanRecord) continue; // Zaten silinmiş veya hiç yoktu

      // Rename ise: yeni isim de DB'de var mı? Varsa bu eski kayıt duplicate'tir
      if (logEntry.event_type === 'renamed' && logEntry.old_file_name) {
        const oldFileName = (logEntry.old_file_name || '').trim().toUpperCase();
        // old_file_name hala DB'deyse — yeni isim yüklendikten sonra eski silinmemiş demek
        const oldRecord = allRecords.find(r =>
          r.file_name && r.file_name.trim().toUpperCase() === oldFileName
        );
        if (!oldRecord) continue; // Eski kayıt zaten yok, geç
        
        console.log(`[REVERSE-SYNC] Rename artığı: ${oldFileName} → ${deletedFileName}, eski kayıt siliniyor`);
        await withRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.delete(oldRecord.id)
        ).catch(e => console.warn(`Silinemedi: ${oldRecord.id}`, e.message));
        deletedCount++;
        details.push(`Rename artığı silindi: ${oldFileName}`);
      } else if (logEntry.event_type === 'deleted') {
        console.log(`[REVERSE-SYNC] Silinen dosyanın kaydı temizleniyor: ${deletedFileName}`);
        await withRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.delete(orphanRecord.id)
        ).catch(e => console.warn(`Silinemedi: ${orphanRecord.id}`, e.message));
        deletedCount++;
        details.push(`Silinen dosya kaydı temizlendi: ${deletedFileName}`);
      }

      await wait(200); // Rate limit koruması
    }

    console.log(`[REVERSE-SYNC] Tamamlandı: ${deletedCount} kayıt temizlendi`);

    return Response.json({
      success: true,
      deleted: deletedCount,
      details,
      checked_logs: recentDeletes.length,
    });
  } catch (error) {
    console.error('[REVERSE-SYNC] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});