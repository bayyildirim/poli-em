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

    // Watcher'ın raporladığı orphan listesini AppSettings'ten oku
    const orphanSetting = await withRetry(() =>
      base44.asServiceRole.entities.AppSettings.filter({ key: 'orphan_files' })
    );
    
    let orphanData = [];
    if (orphanSetting?.[0]?.value) {
      try {
        orphanData = JSON.parse(orphanSetting[0].value);
      } catch (e) {
        console.warn('[REVERSE-SYNC ORPHAN] Orphan verisi parse edilemedi');
      }
    }

    if (orphanData.length === 0) {
      console.log('[REVERSE-SYNC ORPHAN] Orphan listesi boş. Watcher\'ı çalıştırıp disk raporlamasını bekleyin.');
      return Response.json({
        success: true,
        deleted: 0,
        orphan_count: 0,
        server_records: 0,
        disk_files: 0,
        details: [],
        message: 'Orphan listesi boş. Watcher yeni sürümle çalıştırılmalı.'
      });
    }

    console.log(`[REVERSE-SYNC ORPHAN] ${orphanData.length} orphan kayıt bulundu`);

    // Orphan kayıtları doğrula — hâlâ DB'de var mı? (10.000 limitini aşmak için 3 aşamalı strateji)
    const BATCH = 5000;
    const newestFirst = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH));
    const seenIds = new Set();
    const allRecords = [];
    for (const r of newestFirst) {
      if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
    }
    
    if (newestFirst.length === BATCH) {
      const oldestFirst = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH));
      for (const r of oldestFirst) {
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
      }
      
      const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
      const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
      if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
        const middleBatch = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.filter(
          { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } },
          '-created_date',
          BATCH
        ));
        for (const r of middleBatch) {
          if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
        }
      }
    }
    const existingIds = new Set(allRecords.map(r => r.id));
    const orphanRecords = orphanData.filter(o => existingIds.has(o.id));

    console.log(`[REVERSE-SYNC ORPHAN] ${orphanRecords.length} orphan hâlâ DB'de mevcut`);

    if (orphanRecords.length > 0) {
      orphanRecords.slice(0, 30).forEach(r => {
        console.log(`  🗑️  ${r.file_name} | Şube: ${r.branch_name}`);
      });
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

    // Orphan listesini temizle
    if (deletedCount > 0 && orphanSetting?.[0]) {
      const remaining = orphanData.filter(o => !details.includes(o.file_name));
      await base44.asServiceRole.entities.AppSettings.update(orphanSetting[0].id, { 
        value: JSON.stringify(remaining) 
      });
    }

    console.log(`[REVERSE-SYNC ORPHAN] Tamamlandı: ${deletedCount}/${orphanRecords.length} silindi`);

    return Response.json({
      success: true,
      deleted: deletedCount,
      orphan_count: orphanRecords.length,
      server_records: allRecords.length,
      disk_files: allRecords.length - orphanRecords.length,
      details
    });
  } catch (error) {
    console.error('[REVERSE-SYNC ORPHAN] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});