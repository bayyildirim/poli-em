// Watcher.py scan_and_sync bölümü — tek geçişli hızlı klasör tarama ve imza kontrolü
export const WATCHER_SCAN_SECTION = `_periodic_scan_counter = 0
CACHE_VERIFY_EVERY_N_SCANS = 10

def scan_and_sync(watched_folders, folder_branch_map, branch_name_map=None, is_initial=False, verify_cache=False, fast_startup=False):
    if branch_name_map is None:
        branch_name_map = {}
    print("\\n" + "=" * 60, flush=True)
    print("TARAMA BAŞLATILIYOR" + (" (İLK BAŞLANGIÇ)" if is_initial else "") + (" (CACHE DOĞRULAMA)" if verify_cache else ""), flush=True)
    print("=" * 60, flush=True)

    all_pdf_items = []  # [(Path, resolved_path, signature, branch_id), ...]
    _seen_resolved_lower = {}
    cache = load_scan_cache()
    updated_cache = dict(cache)
    failed_queue = load_failed_queue()
    scan_had_errors = False  # Herhangi bir klasör okunamadıysa True — silme işlemleri güvenli değil
    _scan_t0 = time.time()

    for folder_path in watched_folders:
        try:
            # [SCAN] satırını taramadan ÖNCE yaz — hangi klasörde olduğumuz görünsün
            # (Google Drive / Yandex gibi bulut sürücülerde tarama uzun sürebilir)
            print(f"[SCAN] {folder_path}", flush=True)
            folder_pdf_items = []
            dir_count = 0
            last_progress_at = time.time()
            failed_dirs = []
            default_branch_id = folder_branch_map.get(normalize_path(folder_path))

            def _walk_error(err):
                failed_path = getattr(err, 'filename', None) or str(err)
                failed_dirs.append(failed_path)
                print(f"       [WARN] Alt klasör okunamadı (tekrar denenecek): {failed_path}", flush=True)

            def _resolve_dir_branch(resolved_dir_str):
                p_obj = Path(resolved_dir_str)
                for anc in [p_obj, *p_obj.parents]:
                    anc_key = str(anc).lower()
                    if anc_key in folder_branch_map:
                        return folder_branch_map[anc_key]
                return default_branch_id

            def _scan_tree(base_path):
                nonlocal dir_count, last_progress_at
                # os.scandir kullan: Windows ve bulut sürücülerde boyut + mtime bilgisi
                # klasör listeleme yanıtının içinde hazır gelir; her dosya için ayrı
                # os.stat() ve Path.resolve() çağrısı yapılmaz.
                stack = [base_path]
                while stack:
                    current_dir = stack.pop()
                    try:
                        resolved_dir = str(Path(current_dir).resolve())
                    except Exception:
                        resolved_dir = os.path.abspath(current_dir)
                    dir_branch_id = _resolve_dir_branch(resolved_dir)
                    try:
                        with os.scandir(current_dir) as it:
                            subdirs = []
                            for entry in it:
                                try:
                                    is_symlink = entry.is_symlink()
                                    if not is_symlink and entry.is_dir():
                                        subdirs.append(entry.path)
                                    elif entry.name.lower().endswith(".pdf"):
                                        st = entry.stat()
                                        sig = {
                                            "size": st.st_size,
                                            "mtime": int(st.st_mtime),
                                        }
                                        rpath = str(Path(entry.path).resolve()) if is_symlink else str(Path(resolved_dir) / entry.name)
                                        folder_pdf_items.append((Path(entry.path), rpath, sig, dir_branch_id))
                                except (FileNotFoundError, OSError) as _entry_err:
                                    print(f"[SKIP] Dosya erişilemedi, atlanıyor: {entry.name} ({_entry_err})", flush=True)
                            dir_count += 1
                            subdirs.sort(reverse=True)
                            stack.extend(subdirs)
                    except OSError as err:
                        if not getattr(err, 'filename', None):
                            try:
                                err.filename = current_dir
                            except Exception:
                                pass
                        _walk_error(err)
                        continue
                    # Her 15 saniyede bir ilerleme yaz — donmuş gibi görünmesin
                    if time.time() - last_progress_at >= 15:
                        print(f"       ... taranıyor: {dir_count} klasör, {len(folder_pdf_items)} PDF bulundu (devam ediyor)", flush=True)
                        last_progress_at = time.time()

            _scan_tree(folder_path)

            # Okunamayan klasörleri 3 kez yeniden dene (bulut sürücü geçici hatası olabilir)
            retry_round = 0
            while failed_dirs and retry_round < 3:
                retry_round += 1
                retry_list = failed_dirs
                failed_dirs = []
                print(f"       [RETRY {retry_round}/3] {len(retry_list)} okunamayan klasör 10s sonra tekrar denenecek...", flush=True)
                time.sleep(10)
                for retry_path in retry_list:
                    if retry_path and os.path.isdir(retry_path):
                        _scan_tree(retry_path)

            if failed_dirs:
                scan_had_errors = True
                print(f"", flush=True)
                print(f"       {'!'*50}", flush=True)
                print(f"       [KRİTİK] {len(failed_dirs)} klasör 3 denemeye rağmen OKUNAMADI!", flush=True)
                print(f"       Bu klasörlerdeki PDF'ler BU TARAMADA YÜKLENMEYECEK.", flush=True)
                print(f"       (5 dakika sonraki periyodik taramada tekrar denenecek)", flush=True)
                for fd in failed_dirs[:10]:
                    print(f"         ✗ {fd}", flush=True)
                print(f"       {'!'*50}", flush=True)

            print(f"       → {len(folder_pdf_items)} PDF dosyası bulundu", flush=True)
            for _item in folder_pdf_items:
                _low = _item[1].lower()
                if _low in _seen_resolved_lower:
                    all_pdf_items[_seen_resolved_lower[_low]] = _item
                else:
                    _seen_resolved_lower[_low] = len(all_pdf_items)
                    all_pdf_items.append(_item)
        except Exception as error:
            scan_had_errors = True
            print(f"[ERROR] {folder_path} taranırken hata: {error}", flush=True)

    all_pdfs = [item[0] for item in all_pdf_items]
    _file_sigs = {item[1]: item[2] for item in all_pdf_items}
    _path_branch = {item[1]: item[3] for item in all_pdf_items}

    # Diskte aynı isimli (2+ kez olan) dosyaları raporla
    if is_initial and all_pdfs:
        from collections import Counter as _Counter
        _name_counter = _Counter()
        _name_paths = {}
        for _pdf in all_pdfs:
            _key = normalize_filename(_pdf.name)
            _name_counter[_key] += 1
            _name_paths.setdefault(_key, []).append(str(_pdf))
        _dups = [(k, c) for k, c in _name_counter.items() if c > 1]
        if _dups:
            print(f"\\n{'='*60}", flush=True)
            print(f"[DISK-DUP] Diskte {len(_dups)} farklı isim 2+ kez tekrar ediyor:", flush=True)
            print(f"{'='*60}", flush=True)
            for _k, _c in sorted(_dups, key=lambda x: -x[1]):
                print(f"  📄 {_k} ({_c} kopya)", flush=True)
                for _p in _name_paths.get(_k, []):
                    print(f"      → {_p}", flush=True)
            print(f"{'='*60}\\n", flush=True)
        else:
            print("[DISK-DUP] Diskte tekrarlanan dosya yok. ✓", flush=True)

    if not all_pdfs:
        print("[INFO] Klasörlerde PDF bulunamadı", flush=True)
        save_scan_cache(updated_cache)
        return

    # Diskte artık olmayan dosyaları cache'den temizle
    # SADECE cache'den kaldır, sunucudan SİLME — yanlış silmeleri önlemek için
    # Sunucudan silme işlemi sadece watchdog on_deleted olayı ile olur (gerçek zamanlı)
    # Cache'deki eski/geçersiz yollar sadece cache'den temizlenir
    current_disk_paths = set()
    for _, resolved_path, _, _ in all_pdf_items:
        current_disk_paths.add(resolved_path)
        # Windows'ta büyük/küçük harf farkını da yakala
        current_disk_paths.add(resolved_path.lower())

    if sys.platform == 'win32' and updated_cache:
        _cache_lower = {k.lower(): k for k in list(updated_cache.keys())}
        for _, resolved_path, _, _ in all_pdf_items:
            if resolved_path not in updated_cache:
                _old_key = _cache_lower.get(resolved_path.lower())
                if _old_key and _old_key in updated_cache:
                    updated_cache[resolved_path] = updated_cache.pop(_old_key)

    stale_cache_entries = []
    for cached_path in list(updated_cache.keys()):
        # Cache yolunun disk taramasında bulunup bulunmadığını kontrol et
        if cached_path not in current_disk_paths and cached_path.lower() not in current_disk_paths:
            # Ek güvenlik: os.path.exists ile de kontrol et
            if not os.path.exists(cached_path):
                stale_cache_entries.append(cached_path)

    if stale_cache_entries:
        print(f"[CACHE-CLEANUP] {len(stale_cache_entries)} eski cache kaydı temizleniyor.", flush=True)
        for cached_path in stale_cache_entries:
            del updated_cache[cached_path]
            clear_failed_file(cached_path)
        save_scan_cache(updated_cache)

    # Reverse-sync ve cache-verify orphan kontrolü için kullanılan değişkenleri önceden tanımla
    # (is_initial False olduğunda da aşağıda referans verildiği için UnboundLocalError'u önler)
    server_files_with_folders = []
    disk_file_names = set()
    server_unreachable = False  # Sunucuya ulaşılamadıysa (DNS/ağ hatası) cache doğrulamasını atla

    # TERS SENKRONIZASYON: Sunucudaki dosyaları çek, diskte olmayanları tespit et
    # Bu adım watcher kapalıyken silinen dosyaları yakalar
    # Sadece ilk başlangıç taramasında çalışır (periyodik taramada çalışmaz)
    if is_initial and not fast_startup:
        # Disk dosya isimlerini TEK YÖNLÜ normalize et: Türkçe İ/I/ı → i, fazla boşlukları
        # tek boşluğa indir, küçük harfe çevir. Sunucu tarafıyla (reportDiskFiles) BİREBİR
        # aynı normalizasyon — upper/lower gidip gelme asimetrisi sahte orphan üretiyordu.
        for pdf in all_pdfs:
            disk_file_names.add(norm_match_name(str(pdf.name)))

        try:
            print("[REVERSE-SYNC] Sunucudaki dosya listesi kontrol ediliyor...", flush=True)
            resp = requests.get(
                GET_SERVER_FILES_URL,
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=60,
            )
            if resp.status_code == 200:
                server_data = resp.json()
                server_files_with_folders = server_data.get("files_with_folders", [])
                # Eski format uyumluluğu: files_with_folders yoksa files kullan
                if not server_files_with_folders:
                    server_files_with_folders = [{"name": f, "folder": ""} for f in server_data.get("files", [])]

                # SADECE bu bilgisayarda izlenen şubelerin dosyalarını dikkate al
                active_branch_ids = set(folder_branch_map.values())
                total_server_count = len(server_files_with_folders)
                server_files_with_folders = [
                    item for item in server_files_with_folders
                    if not (isinstance(item, dict) and item.get("branch_id", "") and item.get("branch_id") not in active_branch_ids)
                ]
                print(f"[REVERSE-SYNC] Sunucuda {len(server_files_with_folders)} dosya (izlenen şubeler, toplam: {total_server_count}), diskte {len(all_pdfs)} dosya.", flush=True)

                # Sunucuda olup diskte olmayan dosyaları bul
                orphan_files = []
                for item in server_files_with_folders:
                    server_name = item.get("name", "") if isinstance(item, dict) else item
                    server_folder = item.get("folder", "") if isinstance(item, dict) else ""
                    server_branch = item.get("branch_name", item.get("branch", "")) if isinstance(item, dict) else ""
                    server_branch_id = item.get("branch_id", "") if isinstance(item, dict) else ""
                    
                    # SADECE bu bilgisayarda izlenen şubelerin dosyalarını orphan kontrolüne sok!
                    if server_branch_id and server_branch_id not in active_branch_ids:
                        continue

                    if norm_match_name(server_name) not in disk_file_names:
                        orphan_files.append({"name": server_name, "folder": server_folder, "branch": server_branch, "branch_id": server_branch_id})

                if orphan_files:
                    print(f"", flush=True)
                    print(f"{'='*60}", flush=True)
                    print(f"[REVERSE-SYNC] {len(orphan_files)} dosya sunucuda var ama diskte bulunamadı!", flush=True)
                    print(f"", flush=True)
                    for item in orphan_files[:30]:
                        folder_display = item.get("folder", "") or ""
                        branch_display = item.get("branch", "") or ""
                        info_parts = []
                        if branch_display:
                            info_parts.append(f"Şube: {branch_display}")
                        if folder_display:
                            info_parts.append(f"Klasör: {folder_display}")
                        info_text = " | ".join(info_parts) if info_parts else "(bilgi yok)"
                        name_prefix = f"[{info_text}] " if info_parts else ""
                        print(f"  🗑️  {name_prefix}{item['name']}", flush=True)
                    if len(orphan_files) > 30:
                        print(f"  ... ve {len(orphan_files) - 30} dosya daha", flush=True)
                    print(f"{'='*60}", flush=True)

                    # ŞUBE-BAZLI GÜVENLİK: Bir şubenin diskte HİÇ PDF'i yoksa ama sunucuda o şubeye
                    # ait kayıt varsa, o şube neredeyse kesinlikle bir yol/senkronizasyon sorunu yaşıyor
                    # (klasör bulunamadı, yanlış sürücü, boş geldi). O şubeye ait orphan'ları SİLME.
                    disk_pdf_count_by_branch = {}
                    for _, _, _, _bid in all_pdf_items:
                        if _bid:
                            disk_pdf_count_by_branch[_bid] = disk_pdf_count_by_branch.get(_bid, 0) + 1
                    unsafe_branch_ids = set()
                    for item in orphan_files:
                        obid = item.get("branch_id", "")
                        if obid and disk_pdf_count_by_branch.get(obid, 0) == 0:
                            unsafe_branch_ids.add(obid)
                    if unsafe_branch_ids:
                        blocked = [item for item in orphan_files if item.get("branch_id", "") in unsafe_branch_ids]
                        orphan_files = [item for item in orphan_files if item.get("branch_id", "") not in unsafe_branch_ids]
                        unsafe_names = ", ".join(sorted({branch_name_map.get(b, b) for b in unsafe_branch_ids}))
                        print(f"[REVERSE-SYNC] ⛔ ŞUBE KİLİDİ: '{unsafe_names}' şubesinin diskte hiç dosyası yok ama sunucuda kaydı var.", flush=True)
                        print(f"               Bu bir yol/senkronizasyon sorunudur. Bu şube(ler)deki {len(blocked)} kayıt SİLİNMEYECEK.", flush=True)

                    # OTOMATİK SİLME KALDIRILDI: Watcher artık orphan kayıtları KENDİLİĞİNDEN SİLMEZ.
                    print(f"[REVERSE-SYNC] ℹ️  {len(orphan_files)} olası yetim kayıt tespit edildi — OTOMATİK SİLİNMEDİ.", flush=True)
                    print(f"               Bu kayıtlar yalnızca raporlandı. Silmek istiyorsanız uygulamadaki 'Orphan'ları Sil' butonunu kullanın.", flush=True)
                else:
                    print(f"[REVERSE-SYNC] Tüm sunucu dosyaları diskte mevcut. ✓", flush=True)

                # YENİ: Diskte var ama sunucuda olmayan dosyaları da listele ve cache'den çıkar
                # Böylece bir sonraki tarama bunları tekrar yüklemeyi deneyecek
                server_norm_set = set()
                for item in server_files_with_folders:
                    server_name = item.get("name", "") if isinstance(item, dict) else item
                    server_branch_id = item.get("branch_id", "") if isinstance(item, dict) else ""
                    
                    if server_branch_id and server_branch_id not in active_branch_ids:
                        continue

                    server_norm_set.add(norm_match_name(server_name))

                missing_on_server = []
                for pdf, resolved_path, _, branch_id in all_pdf_items:
                    if norm_match_name(pdf.name) not in server_norm_set:
                        missing_on_server.append((pdf, resolved_path, branch_id))

                if missing_on_server:
                    print(f"", flush=True)
                    print(f"{'='*60}", flush=True)
                    print(f"[REVERSE-SYNC] {len(missing_on_server)} dosya DİSKTE var ama SUNUCUDA YOK!", flush=True)
                    print(f"{'='*60}", flush=True)
                    for pdf, _, branch_id in missing_on_server[:30]:
                        b_name = branch_name_map.get(branch_id, "Bilinmeyen") if branch_id else "Bilinmeyen"
                        folder_display = os.path.basename(str(pdf.parent)) or str(pdf.parent)
                        
                        print(f"  ⚠️  {to_upper_pdf_name(str(pdf))}", flush=True)
                        print(f"      📁 Şube: {b_name} | Klasör: {folder_display}", flush=True)
                    if len(missing_on_server) > 30:
                        print(f"  ... ve {len(missing_on_server) - 30} dosya daha", flush=True)
                    print(f"{'='*60}", flush=True)

                    # Cache'den çıkar — sonraki adım bunları tekrar yükleyecek
                    removed_count = 0
                    for _, rp, _ in missing_on_server:
                        if rp in updated_cache:
                            del updated_cache[rp]
                            removed_count += 1
                        clear_failed_file(rp)
                    if removed_count > 0:
                        print(f"[REVERSE-SYNC] {removed_count} dosya cache'den çıkarıldı, bu taramada yüklenmeyi deneyecek.", flush=True)
                        save_scan_cache(updated_cache)
            else:
                print(f"[WARN] Sunucu dosya listesi alınamadı: {resp.status_code}", flush=True)
                server_unreachable = True
        except Exception as err:
            print(f"[WARN] Ters senkronizasyon hatası: {err}", flush=True)
            print(f"[WARN] Sunucuya ulaşılamıyor — cache doğrulaması ve orphan kontrolü GÜVENLİK için atlanıyor.", flush=True)
            server_unreachable = True

    # Cache'deki ve cache'de olmayan dosyaların sunucu durumunu kontrol et
    # İmzalar klasör taraması sırasında (os.scandir) zaten belleğe alındığı için tekrar disk erişimi yapılmaz.
    uncached_names = []
    uncached_name_to_paths = {}
    cached_names = []
    cached_name_to_paths = {}
    cached_count = 0
    for pdf, resolved_path, signature, _ in all_pdf_items:
        upload_name = to_upper_pdf_name(str(pdf))
        key = normalize_filename(upload_name)
        if updated_cache.get(resolved_path) == signature:
            cached_count += 1
            # Cache'deki dosyaları da kaydet — sunucu kontrolü için
            if key not in cached_name_to_paths:
                cached_name_to_paths[key] = []
                cached_names.append(upload_name)
            cached_name_to_paths[key].append(resolved_path)
            continue
        uncached_names.append(upload_name)
        if key not in uncached_name_to_paths:
            uncached_name_to_paths[key] = []
        uncached_name_to_paths[key].append(resolved_path)
    _scan_elapsed = time.time() - _scan_t0
    print(f"[CACHE] Disk tarama ve imza kontrolü tamam ({_scan_elapsed:.1f}s): {cached_count} cached, {len(uncached_names)} uncached", flush=True)

    # Cache'de olmayan dosyaların sunucu kontrolü
    if uncached_names and not fast_startup and not server_unreachable:
        print(f"[SYNC] {cached_count} dosya cache'de mevcut, {len(uncached_names)} dosyanın sunucu durumu kontrol ediliyor...", flush=True)
        _uncached_pairs = []
        for uname in uncached_names:
            _upaths = uncached_name_to_paths.get(normalize_filename(uname))
            if _upaths:
                _p0 = _upaths[0]
                _bid = _path_branch.get(_p0) or resolve_branch_for_path(Path(_p0), folder_branch_map)
                _uncached_pairs.append((uname, _bid))
        on_server = check_existing_grouped_by_branch(_uncached_pairs)
        not_on_server_count = 0
        backfilled_count = 0
        for upload_name in uncached_names:
            key = normalize_filename(upload_name)
            paths = uncached_name_to_paths.get(key, [])
            if norm_match_name(upload_name) in on_server:
                # Sunucuda var ama cache'de yok — cache'e ekle (backfill)
                for path in paths:
                    if path not in updated_cache:
                        try:
                            sig = _file_sigs.get(path) or get_file_signature(path)
                            updated_cache[path] = sig
                            backfilled_count += 1
                        except Exception:
                            pass
            else:
                # Sunucuda yok — cache'den de çıkar (varsa)
                for path in paths:
                    if path in updated_cache:
                        del updated_cache[path]
                        not_on_server_count += 1
        if backfilled_count > 0:
            print(f"[SYNC] {backfilled_count} dosya sunucuda doğrulanıp cache'e eklendi.", flush=True)
        if not_on_server_count > 0:
            print(f"[SYNC] Sunucuda olmayan {not_on_server_count} dosya cache'den çıkarıldı, tekrar yüklenecek.", flush=True)
        save_scan_cache(updated_cache)
        if not_on_server_count == 0 and backfilled_count == 0:
            print(f"[SYNC] Kontrol edilen dosyalar sunucuda mevcut.", flush=True)

    # Cache'deki dosyaların sunucu kontrolü (sunucudan silinmiş olabilir)
    # Sadece ilk başlangıçta veya her N taramada bir çalışır (performans için)
    if (is_initial or verify_cache) and not fast_startup and cached_names and not server_unreachable:
        print(f"[CACHE-VERIFY] Cache'deki {len(cached_names)} dosyanın sunucu durumu doğrulanıyor...", flush=True)
        _cached_pairs = []
        for uname in cached_names:
            _cpaths = cached_name_to_paths.get(normalize_filename(uname))
            if _cpaths:
                _p0 = _cpaths[0]
                _bid = _path_branch.get(_p0) or resolve_branch_for_path(Path(_p0), folder_branch_map)
                _cached_pairs.append((uname, _bid))
        cached_on_server = check_existing_grouped_by_branch(_cached_pairs)
        removed_from_cache = 0
        for upload_name in cached_names:
            key = normalize_filename(upload_name)
            if norm_match_name(upload_name) not in cached_on_server:
                paths = cached_name_to_paths.get(key, [])
                for path in paths:
                    if path in updated_cache:
                        del updated_cache[path]
                        removed_from_cache += 1
                        print(f"[CACHE-VERIFY] Sunucuda yok, cache'den çıkarıldı: {upload_name}", flush=True)
        
        # ÖZEL KONTROL: Sunucuda olan ama diskte OLMAYAN tüm dosyaları kontrol et
        # Reverse-sync'in işlemediği orphan'ları yakalaması için
        if server_files_with_folders and is_initial:
            print(f"[CACHE-VERIFY] Sunucuda {len(server_files_with_folders)} dosya, diskte {len(all_pdfs)} dosya — eksikler kontrol ediliyor...", flush=True)
            active_branch_ids = set(folder_branch_map.values())
            orphan_check_count = 0
            for item in server_files_with_folders:
                server_name = item.get("name", "") if isinstance(item, dict) else item
                server_branch_id = item.get("branch_id", "") if isinstance(item, dict) else ""
                
                if server_branch_id and server_branch_id not in active_branch_ids:
                    continue

                if norm_match_name(server_name) not in disk_file_names:
                    orphan_check_count += 1
                    if orphan_check_count <= 30:  # İlk 30'unu yazdır
                        _ob = item.get("branch_name", item.get("branch", "")) if isinstance(item, dict) else ""
                        _of = item.get("folder", "") if isinstance(item, dict) else ""
                        _prefix = " | ".join([p for p in [_ob, _of] if p])
                        _prefix = f"[{_prefix}] " if _prefix else ""
                        print(f"[CACHE-VERIFY-ORPHAN] Sunucuda var, diskte yok: {_prefix}{server_name}", flush=True)
            if orphan_check_count > 30:
                print(f"[CACHE-VERIFY-ORPHAN] ... ve {orphan_check_count - 30} dosya daha", flush=True)
        
        if removed_from_cache > 0:
            print(f"[CACHE-VERIFY] {removed_from_cache} dosya sunucuda bulunamadı, tekrar yüklenecek.", flush=True)
            save_scan_cache(updated_cache)
        else:
            print(f"[CACHE-VERIFY] Tüm cache dosyaları sunucuda mevcut. ✓", flush=True)

    files_to_check = []
    uploaded_count = 0
    skipped_count = 0
    retry_success_count = 0
    now = int(time.time())

    for pdf, resolved_path, signature, _ in all_pdf_items:
        if signature is None:
            continue
        failed_info = failed_queue.get(resolved_path)
        should_retry_failed = failed_info and (now - int(failed_info.get("last_failed_at", 0)) >= RETRY_INTERVAL_SECONDS)

        if updated_cache.get(resolved_path) == signature and not should_retry_failed:
            skipped_count += 1
            continue

        files_to_check.append((pdf, resolved_path, signature, bool(should_retry_failed)))

    existing_file_names = set()
    # Dosyaları ŞUBE BAZLI grupla ve sunucuyu her şube için ayrı sorgula.
    # Böylece sunucu tüm DB'yi (21 şube) yüklemek zorunda kalmaz → 502 yok, doğru eşleşme.
    # KRİTİK: fast_startup olsa bile bu kontrol ŞART — yoksa zaten sistemde olan dosyalar
    # tamamen yüklenip sonra "SKIP" dönüyor (network/bant genişliği israfı + çok yavaş).
    name_branch_pairs = [
        (pdf.name, _path_branch.get(resolved_path) or resolve_branch_for_path(pdf, folder_branch_map))
        for pdf, resolved_path, _, is_retry in files_to_check if not is_retry
    ]
    if name_branch_pairs:
        print(f"[INFO] Sunucudaki dosyalar şube bazlı kontrol ediliyor: {len(name_branch_pairs)}", flush=True)
        existing_file_names = check_existing_grouped_by_branch(name_branch_pairs)
        print(f"[INFO] Sunucuda bulunan eşleşme: {len(existing_file_names)}", flush=True)

    pending_upload_total = 0
    for pdf, _, _, is_retry in files_to_check:
        if norm_match_name(pdf.name) in existing_file_names and not is_retry:
            continue
        pending_upload_total += 1

    set_upload_progress(pending_upload_total, 0)

    # Bulk upload modu: bekleyen dosya varsa debounce'u kapat
    global _bulk_upload_mode
    if pending_upload_total > 0:
        _bulk_upload_mode = True
        print(f"[BULK] Bulk upload modu aktif — debounce devre dışı ({pending_upload_total} dosya)", flush=True)

    if pending_upload_total > 0:
        print(f"[WARM-UP] Yükleme fonksiyonları uyandırılıyor ({pending_upload_total} dosya yüklenecek)...", flush=True)
        warm_up_push_endpoints()

    unsynced_files = []

    debounce_skipped_count = 0
    # 1. Aşama: Yükleme görevlerini hazırla (filtrele, şube çöz, debounce uygula)
    upload_tasks = []
    for pdf, resolved_path, signature, is_retry in files_to_check:
        if norm_match_name(pdf.name) in existing_file_names and not is_retry:
            with _cache_lock:
                updated_cache[resolved_path] = signature
            skipped_count += 1
            continue

        # DEBOUNCE: İlk tarama hariç, dosya son DEBOUNCE_SECONDS saniye içinde değiştirildiyse
        # yüklemeyi atla — dosya henüz isim değişikliğine uğrayabilir
        if not is_initial and not is_retry:
            file_age = now - signature.get("mtime", 0)
            if file_age < DEBOUNCE_SECONDS:
                debounce_skipped_count += 1
                print(f"[SCAN-DEBOUNCE] {os.path.basename(str(pdf))} — {file_age}s önce değişti, {DEBOUNCE_SECONDS}s dolmadı, sonraki taramaya bırakılıyor", flush=True)
                continue

        branch_id = _path_branch.get(resolved_path) or resolve_branch_for_path(pdf, folder_branch_map)

        if not branch_id:
            print(f"[ERROR] Şube bulunamadı: {pdf.name} ({pdf.parent})", flush=True)
            unsynced_files.append(f"Şube bulunamadı: {pdf.name} | Klasör: {pdf.parent}")
            mark_failed_file(resolved_path, "", "branch_not_found")
            continue

        b_name = branch_name_map.get(branch_id, "")
        upload_tasks.append((pdf, resolved_path, signature, is_retry, branch_id, b_name))

    # 2. Aşama: Paralel yükleme (2 worker)
    # 4 worker aynı anda yükleyince sunucu fonksiyonu zaman aşımına düşüp kısa devre
    # yapıyordu (HTTP 503). 2 worker + ortak soğuma süresi güvenli sınır.
    if upload_tasks:
        print(f"[PARALLEL] {len(upload_tasks)} dosya paralel yükleniyor (2 worker)...", flush=True)

        def _do_upload(task, seq):
            pdf, resolved_path, signature, is_retry, branch_id, b_name = task
            success = upload_pdf_file(str(pdf), branch_id, branch_name=b_name, seq=seq)
            if success is True:
                try:
                    signature = get_file_signature(str(pdf))
                except Exception:
                    pass
            return (pdf, resolved_path, signature, is_retry, branch_id, b_name, success)

        with ThreadPoolExecutor(max_workers=2) as upload_pool:
            futures = [upload_pool.submit(_do_upload, t, i) for i, t in enumerate(upload_tasks, start=1)]
            for future in as_completed(futures):
                pdf, resolved_path, signature, is_retry, branch_id, b_name, success = future.result()
                with _cache_lock:
                    if success is True:
                        updated_cache[resolved_path] = signature
                        if is_retry:
                            retry_success_count += 1
                        else:
                            uploaded_count += 1
                            log_file_change("created", to_upper_pdf_name(str(pdf)), folder_path=str(pdf.parent), branch_id=branch_id, branch_name=b_name)
                    elif success is None:
                        pass  # Boş dosya — uyarı listesine ekleme, sonraki taramada tekrar denenecek
                    else:
                        unsynced_files.append(f"{pdf.name} | Klasör: {pdf.parent}")

    # Sunucuda zaten var olan ama cache'de olmayan dosyaları da cache'e kaydet
    # Bu sayede bir sonraki taramada gereksiz sunucu kontrolü yapılmaz
    cache_backfill_count = 0
    for pdf, resolved_path, signature, _ in all_pdf_items:
        if resolved_path not in updated_cache:
            if signature and norm_match_name(str(pdf.name)) in existing_file_names:
                updated_cache[resolved_path] = signature
                cache_backfill_count += 1

    if cache_backfill_count > 0:
        print(f"[CACHE-BACKFILL] {cache_backfill_count} dosya sunucuda doğrulanıp cache'e eklendi.", flush=True)

    if debounce_skipped_count > 0:
        print(f"[SCAN-DEBOUNCE] {debounce_skipped_count} dosya henüz {DEBOUNCE_SECONDS}s dolmadığı için ertelendi.", flush=True)

    print(
        f"[INFO] Başlangıç taraması tamamlandı - Yeni yüklenen: {uploaded_count}, Tekrar başarılı: {retry_success_count}, Atlanan: {skipped_count}",
        flush=True,
    )

    # Bulk upload bitti — debounce'u tekrar aç
    if _bulk_upload_mode:
        _bulk_upload_mode = False
        print(f"[BULK] Bulk upload modu kapatıldı — debounce tekrar aktif ({DEBOUNCE_SECONDS}s)", flush=True)

    if unsynced_files:
        print("[WARN] Yüklenemeyen veya eşitlenemeyen dosyalar:", flush=True)
        for file_name in unsynced_files:
            print(f"       - {file_name}", flush=True)

    save_scan_cache(updated_cache)

    # Disk dosya listesini sunucuya raporla (orphan tespiti için)
    if is_initial:
        try:
            disk_report = []
            for pdf, _, _, branch_id in all_pdf_items:
                disk_report.append({
                    "name": to_upper_pdf_name(str(pdf)),
                    "folder": str(pdf.parent),
                    "branch_id": branch_id or "",
                })
            print(f"[REPORT-DISK] {len(disk_report)} dosya sunucuya raporlanıyor...", flush=True)
            # Ağ/DNS hatasına karşı 3 kez dene — bu rapor uygulamadaki 'Orphan'ları Sil'
            # butonunun kullandığı listeyi oluşturur, başarısız olursa buton 0/0 der.
            resp = None
            for _rd_attempt in range(3):
                try:
                    resp = requests.post(
                        REPORT_DISK_FILES_URL,
                        json={"disk_files": disk_report},
                        headers={"X-Watcher-Token": CONFIG["agent_token"]},
                        timeout=120,
                    )
                    break
                except Exception as _rd_err:
                    print(f"[REPORT-DISK] Deneme {_rd_attempt + 1}/3 başarısız: {_rd_err}", flush=True)
                    if _rd_attempt < 2:
                        time.sleep(10)
            if resp is None:
                raise Exception("Sunucuya ulaşılamadı (3 deneme)")
            if resp.status_code == 200:
                data = resp.json()
                orphan_count = data.get("orphan_count", 0)
                if orphan_count > 0:
                    print(f"[REPORT-DISK] ⚠️  {orphan_count} orphan kayıt tespit edildi ve sunucuya kaydedildi.", flush=True)
                    print(f"[REPORT-DISK] 👉 Uygulamadan 'Orphan'ları Sil' butonuyla temizleyebilirsiniz.", flush=True)
                    for orphan in data.get("orphans", [])[:20]:
                        print(f"  🗑️  {orphan.get('file_name', '?')} | Şube: {orphan.get('branch_name', '?')}", flush=True)
                else:
                    print(f"[REPORT-DISK] Tüm sunucu kayıtları diskte mevcut. ✓", flush=True)
            else:
                print(f"[REPORT-DISK] Raporlama hatası: {resp.status_code}", flush=True)
        except Exception as err:
            print(f"[REPORT-DISK] Raporlama başarısız: {err}", flush=True)`;