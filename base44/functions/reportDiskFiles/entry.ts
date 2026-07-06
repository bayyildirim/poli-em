import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const agentToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incoming = req.headers.get('x-watcher-token');

  if (!agentToken || incoming !== agentToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  try {
    const body = await req.json();
    const diskFiles = body.disk_files || []; // [{name, folder, branch_id}]

    if (!Array.isArray(diskFiles) || diskFiles.length === 0) {
      return Response.json({ error: 'disk_files array required' }, { status: 400 });
    }

    console.log(`[REPORT-DISK] Watcher'dan ${diskFiles.length} dosya raporu alındı`);

    // Disk dosya adlarını normalize et
    const diskNorm = new Set(
      diskFiles.map(f => String(f.name || '').trim().toLowerCase()).filter(Boolean)
    );

    // Sunucudaki tüm kayıtları çek (10.000 limitini aşmak için 3 aşamalı strateji)
    const BATCH = 5000;
    const newestFirst = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH);
    const seenIds = new Set();
    const allRecords = [];
    for (const r of newestFirst) {
      if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
    }
    
    if (newestFirst.length === BATCH) {
      const oldestFirst = await base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH);
      for (const r of oldestFirst) {
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
      }
      
      const newestBatchOldestDate = newestFirst[newestFirst.length - 1]?.created_date;
      const oldestBatchNewestDate = oldestFirst[oldestFirst.length - 1]?.created_date;
      if (newestBatchOldestDate && oldestBatchNewestDate && oldestBatchNewestDate < newestBatchOldestDate) {
        const middleBatch = await base44.asServiceRole.entities.PolicyRecord.filter(
          { created_date: { $gte: oldestBatchNewestDate, $lte: newestBatchOldestDate } },
          '-created_date',
          BATCH
        );
        for (const r of middleBatch) {
          if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
        }
      }
    }
    console.log(`[REPORT-DISK] Sunucuda ${allRecords.length} kayıt`);

    // Sunucuda olup diskte olmayanları bul
    const orphans = allRecords.filter(r => {
      if (!r.file_name) return false;
      return !diskNorm.has(String(r.file_name).trim().toLowerCase());
    });

    console.log(`[REPORT-DISK] ${orphans.length} orphan kayıt bulundu (sunucuda var, diskte yok)`);
    orphans.slice(0, 30).forEach(r => {
      console.log(`  🗑️  ${r.file_name} | Şube: ${r.branch_name} | Klasör: ${r.folder_path}`);
    });

    // Tersi: diskte olup sunucuda olmayanlar (gerçek eksikler)
    const serverNorm = new Set(
      allRecords.filter(r => r.file_name).map(r => String(r.file_name).trim().toLowerCase())
    );
    const missingOnServer = diskFiles.filter(f => {
      const n = String(f.name || '').trim().toLowerCase();
      return n && !serverNorm.has(n);
    });
    console.log(`[REPORT-DISK] ${missingOnServer.length} dosya diskte var ama sunucuda YOK (gerçek eksikler)`);
    missingOnServer.slice(0, 50).forEach(f => {
      console.log(`  ⚠️  ${f.name} | Şube: ${f.branch_id} | Klasör: ${f.folder}`);
    });

    // AppSettings'e orphan listesini kaydet (UI'dan görülebilsin)
    // Not: liste çok büyükse alan boyutu limitini aşmaması için ilk 500 kayıtla sınırla
    const orphanData = orphans.slice(0, 500).map(r => ({
      id: r.id,
      file_name: r.file_name,
      branch_name: r.branch_name || '',
      folder_path: r.folder_path || ''
    }));

    const existing = await base44.asServiceRole.entities.AppSettings.filter({ key: 'orphan_files' });
    const orphanValue = JSON.stringify(orphanData);
    if (existing?.[0]) {
      await base44.asServiceRole.entities.AppSettings.update(existing[0].id, { value: orphanValue });
    } else {
      await base44.asServiceRole.entities.AppSettings.create({ key: 'orphan_files', value: orphanValue });
    }

    return Response.json({
      success: true,
      disk_count: diskNorm.size,
      server_count: allRecords.length,
      orphan_count: orphans.length,
      orphans: orphanData.slice(0, 50)
    });
  } catch (error) {
    console.error('[REPORT-DISK] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});