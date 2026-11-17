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

    // Agresif, simetrik normalizasyon. Diskteki dosya adı ile DB kaydı arasında
    // sık görülen uyuşmazlıkları ortadan kaldırır:
    //  1) Türkçe İ/I/ı harf farkları → hepsi 'i'
    //  2) Uzantı harf düzeni (.PDF/.pdf) ve fazla noktalar (tss..pdf) → temizlenir
    //  3) Baştaki tüm sıra numarası blokları → atılır. Diskte dosyalar yeniden
    //     numaralandırıldığında (örn "20-07A---" → "21-07A---", hatta "282-24-05N---")
    //     aynı poliçe farklı isim sanılıp hem orphan hem eksik listesine düşüyordu.
    //     Birden fazla baştaki numara bloğu olabilir; hepsini tekrar tekrar atıyoruz.
    //  4) Kalan tüm tire (-, --, ---) ve boşluk grupları tek boşluğa indirilir; böylece
    //     "20-07A---VAHİT" ile "20-07A-VAHİT" veya "07A VAHİT" birebir eşleşir.
    const normName = (s) => {
      let v = String(s || '')
        .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
        .toLowerCase()
        .replace(/\.+pdf$/i, '');
      let prev;
      do { prev = v; v = v.replace(/^\s*\d{1,4}[a-zçğıöşü]?\s*[-–—]+\s*/i, ''); } while (v !== prev);
      return v.replace(/[-–—\s]+/g, ' ').trim();
    };

    const nameVariants = (s) => {
      const v = normName(s);
      return v ? [v] : [];
    };

    // Klasör adı normalizasyonu — computeShortFolderPath ile aynı mantık:
    // son klasör segmenti, ay adı içeriyorsa yalnızca ay adına indirgenir.
    const MONTHS_TR = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
    const normFolder = (s) => {
      const last = String(s || '').replace(/[/\\]+$/, '').split(/[/\\]/).filter(Boolean).pop() || '';
      const upper = last.toLocaleUpperCase('tr-TR');
      for (const m of MONTHS_TR) {
        if (upper.includes(m)) return m;
      }
      return upper;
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

    // Dosya artık eski klasöründe olmayabilir (taşınmış): kaydın klasör bilgisini
    // dosyanın diskteki GÜNCEL klasörüne taşı. Aynı isim birden fazla klasörde
    // görünüyorsa (belirsiz durum) dokunma.
    const diskFoldersByNorm = new Map();
    diskFiles.forEach(f => {
      const folder = normFolder(f.folder);
      if (!folder) return;
      nameVariants(f.name).forEach(v => {
        if (!diskFoldersByNorm.has(v)) diskFoldersByNorm.set(v, new Set());
        diskFoldersByNorm.get(v).add(folder);
      });
    });

    const orphanIds = new Set(orphans.map(r => r.id));

    // Dosya diskte yeniden adlandırılmışsa (fiyat eklenmiş, düzeltilmiş vb.) yeni kayıt
    // "mükerrer" damgası alırken dosyası silinmiş ESKİ kayıt "orijinal" kabul ediliyordu.
    // Bu durumda poliçeyi gerçek dosyayı taşıyan kayıtta tutmak için mükerrer işaretini
    // kaldırıyoruz; dosyası olmayan eski kayıt orphan listesinde kalır.
    // Disk raporu şüpheliyse (çok yüksek orphan oranı) hiçbir kayda dokunmuyoruz.
    const orphanRatio = allRecords.length ? orphans.length / allRecords.length : 0;
    let promoted = 0;
    if (orphanRatio <= 0.1) {
      const byId = new Map(allRecords.map(r => [r.id, r]));
      const promoteCandidates = allRecords.filter(r => {
        if (orphanIds.has(r.id)) return false;
        const dupOf = r.extracted_data?._duplicate_of;
        if (!dupOf) return false;
        const orig = byId.get(dupOf);
        return !!orig && orphanIds.has(orig.id);
      });
      for (const r of promoteCandidates) {
        const data = { ...(r.extracted_data || {}) };
        delete data._duplicate_of;
        delete data._duplicate_police_no;
        const patch = { extracted_data: data };
        if (r.extraction_status === 'duplicate') patch.extraction_status = 'completed';
        if (String(r.extraction_error || '').includes('Mükerrer')) patch.extraction_error = '';
        await base44.asServiceRole.entities.PolicyRecord.update(r.id, patch);
        promoted++;
      }
      if (promoted > 0) console.log(`[REPORT-DISK] ${promoted} kaydın mükerrer işareti kaldırıldı (dosyası yeniden adlandırılmış)`);
    }

    let folderFilled = 0;
    let folderMoved = 0;
    const folderUpdates = allRecords.filter(r => {
      if (!r.file_name || orphanIds.has(r.id)) return false;
      const folders = new Set();
      nameVariants(r.file_name).forEach(v => {
        const set = diskFoldersByNorm.get(v);
        if (set) set.forEach(f => folders.add(f));
      });
      if (folders.size !== 1) return false;
      return normFolder(r.folder_path) !== [...folders][0];
    }).slice(0, 200);

    for (const r of folderUpdates) {
      const folders = new Set();
      nameVariants(r.file_name).forEach(v => {
        const set = diskFoldersByNorm.get(v);
        if (set) set.forEach(f => folders.add(f));
      });
      if (folders.size !== 1) continue;
      const target = [...folders][0];
      await base44.asServiceRole.entities.PolicyRecord.update(r.id, { folder_path: target });
      if (r.folder_path) folderMoved++; else folderFilled++;
    }
    if (folderMoved > 0) console.log(`[REPORT-DISK] ${folderMoved} kaydın klasörü dosyanın güncel konumuna taşındı`);
    if (folderFilled > 0) console.log(`[REPORT-DISK] ${folderFilled} kaydın boş klasör alanı diskten dolduruldu`);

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
      folder_filled: folderFilled,
      folder_moved: folderMoved,
      promoted,
      orphans: orphanData.slice(0, 50)
    });
  } catch (error) {
    console.error('[REPORT-DISK] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});