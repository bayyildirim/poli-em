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

    // Tek yönlü, simetrik normalizasyon. Diskteki dosya adı ile DB kaydı arasında
    // sık görülen 3 uyuşmazlığı ortadan kaldırır:
    //  1) Türkçe İ/I/ı harf farkları → hepsi 'i'
    //  2) Fazla/baştaki/sondaki boşluklar → tek boşluğa indir (çift boşluklu adlar var)
    //  3) Uzantı harf düzeni (.PDF/.pdf) → toLowerCase ile eşitlenir
    // İki-yönlü upper/lower varyasyon üretmiyoruz — toUpperCase()'in noktalı İ üretmesi
    // asimetriye ve diskteki dosyaların yanlışlıkla orphan sanılmasına yol açıyordu.
    const normName = (s) => String(s || '')
      .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
      .toLowerCase()
      .replace(/\.+pdf$/i, '')
      // Uzantı öncesi fazladan noktaları da temizle (örn "tss..pdf" → "tss")
      // Baştaki sıra numarası ön-ekini kaldır (örn "041e-", "008y-", "12-").
      // Diskte dosyalar yeniden numaralandırıldığında (041E → 083E) aynı poliçe
      // farklı isim sanılıp hem orphan hem eksik listesine düşüyordu. Ön-eki atarak
      // isim gövdesiyle eşleştiriyoruz.
      .replace(/^\s*\d{1,4}[a-zçğıöşü]?\s*-\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    const nameVariants = (s) => {
      const v = normName(s);
      return v ? [v] : [];
    };

    // Disk dosya adlarını normalize et
    const diskNorm = new Set();
    diskFiles.forEach(f => nameVariants(f.name).forEach(v => diskNorm.add(v)));

    // SADECE bu watcher'ın raporladığı şubelerin kayıtlarını çek
    // (Tüm DB'yi çekmek hem 500/timeout'a yol açıyordu hem de izlenmeyen
    //  şubelerin dosyalarını yanlışlıkla "yetim" sayıyordu)
    const branchIds = [...new Set(diskFiles.map(f => String(f.branch_id || '').trim()).filter(Boolean))];
    if (branchIds.length === 0) {
      return Response.json({ error: 'disk_files içinde branch_id yok' }, { status: 400 });
    }

    const seenIds = new Set();
    const allRecords = [];
    const PAGE = 5000;
    for (const branchId of branchIds) {
      let skip = 0;
      while (true) {
        const batch = await base44.asServiceRole.entities.PolicyRecord.filter(
          { branch_id: branchId }, '-created_date', PAGE, skip
        );
        for (const r of batch) {
          if (!seenIds.has(r.id)) { seenIds.add(r.id); allRecords.push(r); }
        }
        if (batch.length < PAGE) break;
        skip += PAGE;
      }
    }
    console.log(`[REPORT-DISK] ${branchIds.length} şubede ${allRecords.length} kayıt`);

    // Sunucuda olup diskte olmayanları bul — kaydın adını da tüm
    // varyasyonlarıyla kontrol et (hiçbir varyasyon diskte yoksa orphan'dır)
    const orphans = allRecords.filter(r => {
      if (!r.file_name) return false;
      return !nameVariants(r.file_name).some(v => diskNorm.has(v));
    });

    console.log(`[REPORT-DISK] ${orphans.length} orphan kayıt bulundu (sunucuda var, diskte yok)`);
    orphans.slice(0, 30).forEach(r => {
      console.log(`  🗑️  ${r.file_name} | Şube: ${r.branch_name} | Klasör: ${r.folder_path}`);
    });

    // Tersi: diskte olup sunucuda olmayanlar (gerçek eksikler)
    const serverNorm = new Set();
    allRecords.filter(r => r.file_name).forEach(r => nameVariants(r.file_name).forEach(v => serverNorm.add(v)));
    const missingOnServer = diskFiles.filter(f => {
      const vs = nameVariants(f.name);
      return vs.length > 0 && !vs.some(v => serverNorm.has(v));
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