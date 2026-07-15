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

    // SADECE bu watcher'ın raporladığı şubelerin kayıtlarını çek
    // (Tüm DB'yi çekmek hem 500/timeout'a yol açıyordu hem de izlenmeyen
    //  şubelerin dosyalarını yanlışlıkla "yetim" sayıyordu)
    const branchIds = [...new Set(diskFiles.map(f => String(f.branch_id || '').trim()).filter(Boolean))];
    if (branchIds.length === 0) {
      return Response.json({ error: 'disk_files içinde branch_id yok' }, { status: 400 });
    }

    const seenIds = new Set();
    const allRecords = [];
    for (const branchId of branchIds) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.filter(
        { branch_id: branchId }, '-created_date', 10000
      );
      for (const r of batch) {
        if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
      }
    }
    console.log(`[REPORT-DISK] ${branchIds.length} şubede ${allRecords.length} kayıt`);

    // Sunucuda olup diskte olmayanları bul
    // Elle yüklenen kayıtları (folder_path boş) hariç tut — bunlar watcher'ın izlediği
    // klasörlerde bulunmaz, diskte "yok" görünür ama orphan değildir.
    const orphans = allRecords.filter(r => {
      if (!r.file_name) return false;
      const isManual = !r.folder_path || String(r.folder_path).trim() === '';
      if (isManual) return false;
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