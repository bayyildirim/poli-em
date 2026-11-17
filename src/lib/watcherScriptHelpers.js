// Watcher Python helper functions (Yandex status, update, config, server file lookup)
// Extracted from watcherScript.js to keep modules focused and maintainable.

export const WATCHER_HELPERS_SECTION = `
def check_yandex_disk_status(watched_folders):
    """
    Yandex Disk'in çalışıp çalışmadığını ve senkronize olduğunu teyit et.
    İzlenen klasörlerden herhangi biri Yandex Disk altındaysa kontrol yapılır.
    Sonuçları bir dict olarak döner (sunucuya heartbeat ile gönderilir).
    """
    result_status = {
        "checked": False,
        "process_running": False,
        "status_file_age_minutes": None,
        "yandex_folders_total": 0,
        "yandex_folders_accessible": 0,
        "yandex_folders_empty": 0,
        "overall_ok": True,
        "message": "Yandex kontrolü devre dışı",
    }
    return result_status


def send_heartbeat(watcher_id, watched_folders_count, yandex_status):
    try:
        _get_http_session().post(
            HEARTBEAT_URL,
            json={
                "watcher_id": watcher_id,
                "version": WATCHER_VERSION,
                "watched_folders": watched_folders_count,
                "yandex_status": yandex_status,
            },
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=30,
        )
    except Exception as err:
        print(f"[WARN] Heartbeat gönderilemedi: {err}", flush=True)


def run_heartbeat_loop(watcher_id, watched_folders, stop_event):
    """Periyodik olarak heartbeat gönderir."""
    while not stop_event.is_set():
        try:
            send_heartbeat(watcher_id, len(watched_folders), None)
        except Exception as err:
            print(f"[WARN] Heartbeat döngüsü hatası: {err}", flush=True)
        if stop_event.wait(HEARTBEAT_INTERVAL_SECONDS):
            break


def _restart_watcher(current_path):
    """Windows'ta os.execv konsol penceresini kapatır ve boşluklu dosya yollarını böler.
    subprocess.call yeni sürümü AYNI PENCEREDE çalıştırır; pencere asla kapanmaz."""
    import subprocess
    sys.stdout.flush()
    sys.stderr.flush()
    if sys.platform == "win32":
        exit_code = subprocess.call([sys.executable, str(current_path)])
        os._exit(exit_code if isinstance(exit_code, int) else 0)
    else:
        os.execv(sys.executable, [sys.executable, str(current_path)])


def check_for_update(restart_immediately=True):
    """Sunucudaki yeni watcher sürümünü atomik olarak indirir ve aynı pencerede yeniden başlatır."""
    global _update_restart_requested
    try:
        response = requests.get(
            WATCHER_UPDATE_URL,
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=60,
        )
        if response.status_code == 404:
            return False
        response.raise_for_status()
        latest_version = response.headers.get("X-Watcher-Version", "").strip()
        if not latest_version or latest_version == WATCHER_VERSION:
            return False

        script_content = response.text
        if not script_content.startswith("#!/usr/bin/env python3"):
            print("[UPDATE] Geçersiz güncelleme içeriği alındı; güncelleme iptal edildi.", flush=True)
            return False

        current_path = Path(__file__).resolve()
        update_path = current_path.with_suffix(".py.new")
        with open(update_path, "w", encoding="utf-8", newline="\\n") as update_file:
            update_file.write(script_content)
        py_compile.compile(str(update_path), doraise=True)
        os.replace(update_path, current_path)
        print(f"[UPDATE] Watcher güncellendi: {WATCHER_VERSION} → {latest_version}", flush=True)
        if not restart_immediately:
            print("[UPDATE] Aktif izleyiciler durdurulup aynı pencerede yeni sürüme geçiliyor...", flush=True)
            _update_restart_requested = True
            return True
        print("[UPDATE] Yeni sürüm aynı pencerede başlatılıyor...", flush=True)
        try:
            _restart_watcher(current_path)
        except Exception as restart_err:
            print(f"[UPDATE] Otomatik yeniden başlatma yapılamadı ({restart_err}); güncel sürüm bir sonraki başlangıçta çalışacak.", flush=True)
        return True
    except Exception as error:
        print(f"[UPDATE] Güncelleme kontrolü başarısız: {error}", flush=True)
    return False


def load_config():
    try:
        print("[INFO] Sunucudan yapılandırma indiriliyor...", flush=True)
        response = requests.get(
            CONFIG["config_url"],
            params={"agent_token": CONFIG["agent_token"]},
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=45,
        )

        if response.status_code == 200:
            config_data = response.json()
            print(f"[OK] {len(config_data.get('branches', []))} şube bulundu", flush=True)
            return config_data

        print(f"[ERROR] Yapılandırma indirilemedi: {response.status_code}", flush=True)
        print(response.text[:200], flush=True)
        return None
    except Exception as error:
        print(f"[ERROR] Yapılandırma indirme hatası: {error}", flush=True)
        return None


def get_existing_file_names(file_names, branch_id=None):
    if not file_names:
        return set()

    normalized_names = list(set(str(n).strip() for n in file_names if n))
    existing = set()
    batch_size = 1500
    session = _get_http_session()

    try:
        for index in range(0, len(normalized_names), batch_size):
            batch = normalized_names[index:index + batch_size]
            attempt = 0
            max_retries = 6
            batch_success = False
            current_batch_size = len(batch)

            while attempt < max_retries and not batch_success:
                try:
                    payload = {"file_names": batch}
                    if branch_id:
                        payload["branch_id"] = branch_id
                    response = session.post(
                        GET_EXISTING_FILES_URL,
                        json=payload,
                        headers={"X-Watcher-Token": CONFIG["agent_token"]},
                        timeout=60,
                    )

                    if response.status_code == 200:
                        data = response.json()
                        for name in data.get("existing_file_names", []):
                            existing.add(norm_match_name(name))
                        batch_success = True
                    elif response.status_code in [429, 500, 502, 503, 504]:
                        attempt += 1
                        if response.status_code in [502, 503, 504] and current_batch_size > 25 and attempt >= 2:
                            half = current_batch_size // 2
                            print(f"[RETRY] {response.status_code} ısrar ediyor, batch ikiye bölünüyor ({current_batch_size} → {half})...", flush=True)
                            sub_a = batch[:half]
                            sub_b = batch[half:]
                            existing.update(get_existing_file_names(sub_a, branch_id))
                            existing.update(get_existing_file_names(sub_b, branch_id))
                            batch_success = True
                            continue
                        if attempt < max_retries:
                            wait_time = min(2 ** attempt + (attempt * 0.5), 30)
                            print(f"[RETRY] Batch kontrol hatası ({response.status_code}), {wait_time:.0f}s sonra yeniden deneniyor... ({attempt}/{max_retries})", flush=True)
                            time.sleep(wait_time)
                        else:
                            print(f"[WARN] Batch kontrol başarısız ({response.status_code}) {max_retries} denemeden sonra, atlanıyor", flush=True)
                            batch_success = True
                    else:
                        print(f"[WARN] Batch kontrol başarısız: {response.status_code}", flush=True)
                        batch_success = True
                except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as net_error:
                    _reset_http_session()
                    session = _get_http_session()
                    attempt += 1
                    if attempt < max_retries:
                        wait_time = min(2 ** attempt + (attempt * 0.5), 30)
                        print(f"[WARN] Ağ hatası (deneme {attempt}/{max_retries}): {net_error}, {wait_time:.0f}s sonra yeniden deneniyor...", flush=True)
                        time.sleep(wait_time)
                    else:
                        print(f"[WARN] Batch kontrol ağ hatası, atlanıyor: {net_error}", flush=True)
                        batch_success = True
                except Exception as batch_error:
                    attempt += 1
                    if attempt < max_retries:
                        wait_time = min(2 ** attempt, 30)
                        print(f"[WARN] Batch hatası (deneme {attempt}/{max_retries}): {batch_error}, {wait_time:.0f}s sonra yeniden deneniyor...", flush=True)
                        time.sleep(wait_time)
                    else:
                        print(f"[WARN] Batch kontrol başarısız, atlanıyor: {batch_error}", flush=True)
                        batch_success = True

        return existing
    except Exception as error:
        print(f"[WARN] Dosya kontrol hatası: {error}", flush=True)
        return existing


def resolve_branch_for_path(pdf_path, folder_branch_map):
    """Bir PDF yolunun hangi şubeye ait olduğunu üst klasörlerine bakarak bulur."""
    for parent in [pdf_path.parent, *pdf_path.parents]:
        parent_key = normalize_path(str(parent))
        if parent_key in folder_branch_map:
            return folder_branch_map[parent_key]
    return None


def check_existing_grouped_by_branch(name_branch_pairs):
    """Dosyaları şube bazlı gruplayıp sunucuyu HER ŞUBE İÇİN AYRI sorgular."""
    groups = {}
    for upload_name, branch_id in name_branch_pairs:
        groups.setdefault(branch_id or "", []).append(upload_name)

    existing = set()
    for branch_id, names in groups.items():
        result = get_existing_file_names(names, branch_id=branch_id or None)
        existing.update(result)
    return existing
`;