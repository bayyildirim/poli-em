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
      await wait(1500 * (attempt + 1));
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const dryRun = body.dry_run !== false; // default: sadece listele, silme

    // Tüm kayıtları çek
    const allRecords = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('-created_date', 10000)
    );

    console.log(`[ORPHAN] Toplam ${allRecords.length} kayıt`);

    // Dosya adlarına göre grupla
    const nameMap = new Map(); // normalized_name -> [records]
    for (const r of allRecords) {
      if (!r.file_name) continue;
      const key = r.file_name.trim().toLowerCase();
      if (!nameMap.has(key)) nameMap.set(key, []);
      nameMap.get(key).push(r);
    }

    const uniqueCount = nameMap.size;
    const noFileName = allRecords.filter(r => !r.file_name).length;
    console.log(`[ORPHAN] Benzersiz dosya: ${uniqueCount}, file_name yok: ${noFileName}`);

    // Duplikatları bul
    const duplicates = [];
    const toDelete = [];
    
    for (const [name, records] of nameMap) {
      if (records.length > 1) {
        // En yeni kaydı tut, diğerlerini sil
        records.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
        const keep = records[0];
        const extras = records.slice(1);
        
        duplicates.push({
          file_name: keep.file_name,
          count: records.length,
          keep_id: keep.id,
          keep_date: keep.created_date,
          delete_ids: extras.map(r => r.id),
          delete_dates: extras.map(r => r.created_date),
        });
        
        toDelete.push(...extras);
      }
    }

    // file_name olmayanları da orphan say
    const noNameRecords = allRecords.filter(r => !r.file_name);
    
    console.log(`[ORPHAN] ${duplicates.length} duplikat grup, ${toDelete.length} silinecek kayıt, ${noNameRecords.length} isimsiz kayıt`);
    
    const totalOrphans = toDelete.length + noNameRecords.length;
    
    // İlk 20 duplikatı logla
    duplicates.slice(0, 20).forEach(d => {
      console.log(`  📋 ${d.file_name} x${d.count} (${d.delete_ids.length} silinecek)`);
    });
    noNameRecords.slice(0, 10).forEach(r => {
      console.log(`  ❓ file_name yok: id=${r.id}, branch=${r.branch_name}, status=${r.extraction_status}`);
    });

    let deletedCount = 0;
    
    if (!dryRun) {
      // Duplikatları sil
      for (const record of toDelete) {
        try {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.delete(record.id));
          deletedCount++;
          console.log(`[DEL] ${record.file_name} (${record.id})`);
          if (deletedCount % 5 === 0) await wait(300);
        } catch (e) {
          console.warn(`[ERR] Silinemedi: ${record.id} - ${e.message}`);
        }
      }
      
      // İsimsiz kayıtları sil
      for (const record of noNameRecords) {
        try {
          await withRetry(() => base44.asServiceRole.entities.PolicyRecord.delete(record.id));
          deletedCount++;
          console.log(`[DEL] isimsiz kayıt (${record.id})`);
          if (deletedCount % 5 === 0) await wait(300);
        } catch (e) {
          console.warn(`[ERR] Silinemedi: ${record.id} - ${e.message}`);
        }
      }
    }

    return Response.json({
      success: true,
      dry_run: dryRun,
      total_records: allRecords.length,
      unique_files: uniqueCount,
      no_file_name: noNameRecords.length,
      duplicate_groups: duplicates.length,
      total_orphans: totalOrphans,
      deleted: deletedCount,
      duplicates: duplicates.slice(0, 50),
      no_name_ids: noNameRecords.slice(0, 20).map(r => ({ id: r.id, branch: r.branch_name, status: r.extraction_status })),
    });
  } catch (error) {
    console.error('[ORPHAN] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});