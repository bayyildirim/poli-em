// Watcher.py script content - maintained as a JS string for download
// Versiyon DB'den (AppSettings) okunur, script içinde __VERSION__ placeholder kullanılır
// FALLBACK_VERSION: sadece DB'den çekilemezse kullanılır, güncellemeye gerek YOK

import { WATCHER_SCAN_SECTION } from '@/lib/watcherScriptScan';
import { WATCHER_HELPERS_SECTION } from '@/lib/watcherScriptHelpers';

const VERSION_PLACEHOLDER = '__WATCHER_VERSION__';

export let WATCHER_VERSION = 'watcher-v2026.09.14-95'; // sadece UI badge için fallback

export function getWatcherScriptContent() {
  return `#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve senkronizasyon scripti
Sürüm: ${VERSION_PLACEHOLDER}
Bilgisayarınızda arka planda çalışır ve belirlediğiniz klasörleri izler.
"""

import os
import sys
import json
import time
import threading
import re
import py_compile
from pathlib import Path

# Windows: Konsol penceresinde "QuickEdit Mode" kapat — kullanıcı pencereye
# tıklayınca script DONUYOR/DURUYOR ve sonra kapanmış gibi görünüyor. Bu satırlar
# o davranışı engelliyor.
# Ayrıca ANSI/VT100 renk kodlarını etkinleştir (Windows varsayılan olarak kapalı).
if sys.platform == 'win32':
    try:
        import ctypes
        kernel32 = ctypes.windll.kernel32
        STD_INPUT_HANDLE = -10
        STD_OUTPUT_HANDLE = -11
        STD_ERROR_HANDLE = -12
        ENABLE_QUICK_EDIT = 0x0040
        ENABLE_INSERT_MODE = 0x0020
        ENABLE_EXTENDED_FLAGS = 0x0080
        ENABLE_VIRTUAL_TERMINAL_PROCESSING = 0x0004

        # ANSI renk desteğini stdout ve stderr için aç
        for _h in (STD_OUTPUT_HANDLE, STD_ERROR_HANDLE):
            _handle = kernel32.GetStdHandle(_h)
            _mode = ctypes.c_ulong()
            if kernel32.GetConsoleMode(_handle, ctypes.byref(_mode)):
                kernel32.SetConsoleMode(_handle, _mode.value | ENABLE_VIRTUAL_TERMINAL_PROCESSING)

        # QuickEdit Mode kapat
        handle = kernel32.GetStdHandle(STD_INPUT_HANDLE)
        mode = ctypes.c_ulong()
        if kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
            new_mode = mode.value & ~(ENABLE_QUICK_EDIT | ENABLE_INSERT_MODE)
            new_mode |= ENABLE_EXTENDED_FLAGS
            kernel32.SetConsoleMode(handle, new_mode)
    except Exception:
        pass

try:
    import requests
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
except ImportError as e:
    print("\\n" + "!" * 60)
    print(f"[KRİTİK HATA] Gerekli bir modül eksik: {e}")
    print("Lütfen CMD (Komut İstemi) açıp şu komutu çalıştırın:")
    print("pip install requests watchdog")
    print("!" * 60 + "\\n")
    input("Pencereyi kapatmak için Enter'a basın...")
    sys.exit(1)

CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "YONETICI_TOKENI",  # Yönetici hesabıyla Watcher kurulum sayfasındaki değeri buraya yapıştırın
}

PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdfV10"
PUSH_FALLBACK_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdfV10"
CREATE_URL = "https://pdf-pulse-track.base44.app/api/functions/createPolicyRecord"
DELETE_FILE_URL = "https://pdf-pulse-track.base44.app/api/functions/deleteFileRecord"
WATCHER_UPDATE_URL = "https://pdf-pulse-track.base44.app/api/functions/getWatcherUpdate"
LOG_CHANGE_URL = "https://pdf-pulse-track.base44.app/api/functions/logFileChange"
GET_EXISTING_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getExistingFileNames"
GET_SERVER_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getServerFiles"
REPORT_DISK_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/reportDiskFiles"
HEARTBEAT_URL = "https://pdf-pulse-track.base44.app/api/functions/watcherHeartbeat"
WATCHER_VERSION = "${VERSION_PLACEHOLDER}"
HEARTBEAT_INTERVAL_SECONDS = 300  # 5 dakikada bir heartbeat gönder
REVERSE_SYNC_EVERY_N_SCANS = 6  # Her 6 periyodik taramada bir (6x5dk=30dk) reverse-sync çalışır
CACHE_FILE = Path(__file__).with_name("watcher_scan_cache.json")
FAILED_FILE = Path(__file__).with_name("watcher_failed_queue.json")
REQUEST_GAP_SECONDS = 2.5
RETRY_INTERVAL_SECONDS = 300
PERIODIC_SCAN_INTERVAL_SECONDS = 300
_request_lock = threading.Lock()
_last_request_at = 0.0
_missing_folder_count = 0  # Yapılandırmada olup diskte bulunamayan klasör sayısı (silme güvenliği için)
_upload_progress = {
    "total": 0,
    "current": 0,
}
_upload_timing_stats = {
    "count": 0,
    "total_time": 0.0,
    "max_time": 0.0,
    "retry_count": 0,
    "last_summary_at": 0,
}

# ANSI renk kodları — konsolda upload durumu renkli gösterilsin
GREEN = "\\033[92m"
YELLOW = "\\033[93m"
RED = "\\033[91m"
BLUE = "\\033[94m"
RESET = "\\033[0m"
CLEAR_LINE = "\\033[K"
BULK_REQUEST_GAP_SECONDS = 0.35
_print_lock = threading.Lock()
# JSON durum dosyaları (cache + failed queue) paralel worker'lardan aynı anda yazılıyordu.
_state_file_lock = threading.RLock()
_progress_lock = threading.Lock()
_http_local = threading.local()


def _get_http_session():
    """Thread başına kalıcı HTTP Keep-Alive oturumu: her dosyada yeni TLS el sıkışması yapmaz."""
    sess = getattr(_http_local, "session", None)
    if sess is None:
        sess = requests.Session()
        adapter = requests.adapters.HTTPAdapter(pool_connections=4, pool_maxsize=4)
        sess.mount("https://", adapter)
        sess.mount("http://", adapter)
        _http_local.session = sess
    return sess


def _reset_http_session():
    """Zaman aşımı veya bağlantı kopmasında bozuk soketi kapatıp temiz oturuma geç."""
    sess = getattr(_http_local, "session", None)
    if sess is not None:
        try:
            sess.close()
        except Exception:
            pass
        _http_local.session = None


# Sunucu tarafı yükleme fonksiyonu gerçekten HTTP 502/503/504 döndürürse kısa ortak soğuma uygula.
SERVICE_COOLDOWN_STEPS = (15, 35)
_service_cooldown_until = 0.0
_cooldown_lock = threading.Lock()


def _set_service_cooldown(seconds, reason=""):
    global _service_cooldown_until
    with _cooldown_lock:
        target = time.monotonic() + seconds
        if target <= _service_cooldown_until:
            return
        _service_cooldown_until = target
    with _print_lock:
        print(f"\\n{YELLOW}[COOLDOWN] Sunucu yükü yüksek ({reason}). Tüm yüklemeler {seconds}s duraklatıldı.{RESET}", flush=True)


def _wait_service_cooldown():
    while True:
        with _cooldown_lock:
            remaining = _service_cooldown_until - time.monotonic()
        if remaining <= 0:
            return
        time.sleep(min(remaining, 3))


def set_upload_progress(total, current=0):
    with _progress_lock:
        _upload_progress["total"] = max(int(total), 0)
        _upload_progress["current"] = max(int(current), 0)


def increment_upload_progress():
    with _progress_lock:
        _upload_progress["current"] = max(_upload_progress["current"], _upload_progress["total"]) + 1
        _upload_progress["total"] = max(_upload_progress["total"], _upload_progress["current"])
        return _upload_progress["current"], _upload_progress["total"]


def record_upload_timing(elapsed, retries=0):
    """Her 20 dosyada bir ortalama hız özeti yazdır."""
    s = _upload_timing_stats
    with _progress_lock:
        s["count"] += 1
        s["total_time"] += elapsed
        if elapsed > s["max_time"]:
            s["max_time"] = elapsed
        s["retry_count"] += retries
        should_summarize = s["count"] - s["last_summary_at"] >= 20
        if should_summarize:
            s["last_summary_at"] = s["count"]
            avg = s["total_time"] / s["count"]
            count, max_time, retry_total = s["count"], s["max_time"], s["retry_count"]
    if should_summarize:
        with _print_lock:
            print(f"\\n{BLUE}[STATS] {count} dosya — avg: {avg:.1f}s, max: {max_time:.1f}s, retry: {retry_total}{RESET}", flush=True)


def get_upload_progress_label():
    total = _upload_progress.get("total", 0)
    current = _upload_progress.get("current", 0)
    if total > 0 and current > 0:
        return f" [{total}-{current}]"
    return ""


def normalize_path(path):
    return str(Path(path).resolve()).lower()


def normalize_filename(name):
    s = str(name).strip()
    # Türkçe harf uyuşmazlıkları için basit bir normalizasyon
    s = s.replace('İ', 'i').replace('I', 'i').replace('ı', 'i')
    return s.lower()


def norm_match_name(name):
    """Sunucu-disk orphan karşılaştırması için AGRESİF normalizasyon.
    reportDiskFiles fonksiyonundaki normName ile birebir aynı olmalı:
    - Türkçe İ/I/ı → i, küçük harf
    - .PDF/.pdf ve fazla noktalar (tss..pdf) temizlenir
    - Baştaki TÜM sıra numarası blokları (20-07a---, 282-24-05n--- gibi) tekrar tekrar atılır
    - Kalan tüm tire ve boşluk grupları tek boşluğa indirilir (20-07A--- ≡ 20-07A- ≡ 07A )"""
    s = str(name or '').replace('İ', 'i').replace('I', 'i').replace('ı', 'i').lower()
    s = re.sub(r'\\.+pdf$', '', s)  # "tss..pdf" gibi fazla noktaları da temizle
    prev = None
    while prev != s:
        prev = s
        s = re.sub(r'^\\s*\\d{1,4}[a-zçğıöşü]?\\s*[-–—]+\\s*', '', s)
    s = re.sub(r'[-–—\\s]+', ' ', s).strip()
    return s


def to_upper_pdf_name(file_path):
    file_name = os.path.basename(file_path)
    stem, _ = os.path.splitext(file_name)
    # Python upper() Türkçe i/ı dönüşümlerinde JS ile tam uymayabilir, o yüzden JS'in yaptığına benzer bir upper alıyoruz
    stem = stem.replace('i', 'I').replace('ı', 'I')
    return stem.strip().upper() + ".pdf"


def get_file_signature(file_path):
    stats = os.stat(file_path)
    return {
        "size": stats.st_size,
        "mtime": int(stats.st_mtime),
    }


def load_json_file(path_obj):
    if not path_obj.exists():
        return {}

    try:
        with open(path_obj, "r", encoding="utf-8") as file_handle:
            data = json.load(file_handle)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_json_file(path_obj, payload):
    temp_file = Path(str(path_obj) + ".tmp")
    with open(temp_file, "w", encoding="utf-8") as file_handle:
        json.dump(payload, file_handle, ensure_ascii=False, indent=2)
    temp_file.replace(path_obj)


def load_scan_cache():
    with _state_file_lock:
        return load_json_file(CACHE_FILE)


def save_scan_cache(cache):
    with _state_file_lock:
        save_json_file(CACHE_FILE, cache)


def load_failed_queue():
    with _state_file_lock:
        return load_json_file(FAILED_FILE)


def save_failed_queue(queue):
    with _state_file_lock:
        save_json_file(FAILED_FILE, queue)


def failed_queue_key(file_path):
    """failed_queue anahtarları HER ZAMAN resolve edilmiş yol olmalı.
    Yükleme çağrıları ham yol (str(pdf)) gönderiyordu, tarama ise resolve edilmiş
    yolla arıyordu → başarısız dosyalar 5dk sonra HİÇ tekrar denenmiyordu."""
    try:
        return str(Path(file_path).resolve())
    except Exception:
        return str(file_path)


def mark_failed_file(file_path, branch_id, reason):
    key = failed_queue_key(file_path)
    with _state_file_lock:
        queue = load_failed_queue()
        now = int(time.time())
        existing = queue.get(key, {})
        queue[key] = {
            "branch_id": branch_id,
            "reason": reason,
            "retry_count": int(existing.get("retry_count", 0)) + 1,
            "last_failed_at": now,
        }
        save_failed_queue(queue)


def clear_failed_file(file_path):
    key = failed_queue_key(file_path)
    with _state_file_lock:
        queue = load_failed_queue()
        removed = False
        for candidate in (key, str(file_path)):
            if candidate in queue:
                del queue[candidate]
                removed = True
        if removed:
            save_failed_queue(queue)


def warm_up_push_endpoints():
    """Yükleme fonksiyonunu ısıtır ve Keep-Alive bağlantısını hazırlar."""
    session = _get_http_session()
    for url in dict.fromkeys((PUSH_URL, PUSH_FALLBACK_URL)):
        try:
            session.post(
                url,
                json={},
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=(10, 20),
            )
        except Exception:
            _reset_http_session()


def throttle_upload_request():
    global _last_request_at
    with _request_lock:
        gap = BULK_REQUEST_GAP_SECONDS if _bulk_upload_mode else REQUEST_GAP_SECONDS
        now = time.monotonic()
        wait_seconds = gap - (now - _last_request_at)
        if wait_seconds > 0:
            time.sleep(wait_seconds)
        _last_request_at = time.monotonic()


def wait_for_file_ready(file_path, max_wait=20):
    last_signature = None
    stable_count = 0
    start = time.time()

    while time.time() - start < max_wait:
        try:
            if not os.path.exists(file_path):
                return False

            stats = os.stat(file_path)
            current_signature = (stats.st_size, int(stats.st_mtime * 1000))

            if stats.st_size > 0 and current_signature == last_signature:
                stable_count += 1
                if stable_count >= 6:
                    return True
            else:
                stable_count = 0

            last_signature = current_signature
            time.sleep(0.75)
        except Exception:
            return False

    return False


${WATCHER_HELPERS_SECTION}


from concurrent.futures import ThreadPoolExecutor, as_completed
# Tek arka plan kayıt kanalı + geri-basınç (en fazla 2 bekleyen kayıt):
# Bir dosya yüklenirken önceki dosyanın createPolicyRecord+extractPdfData işlemi arkada biter;
# aynı anda 10+ sunucu fonksiyonu birikip pushPdfV10'u tıkamaz.
_create_record_pool = ThreadPoolExecutor(max_workers=1)
_create_backpressure = threading.Semaphore(2)
_pending_create_futures = []
_pending_create_lock = threading.Lock()
_log_pool = ThreadPoolExecutor(max_workers=1)
_cache_lock = threading.Lock()


def log_file_change(event_type, file_name, folder_path=None, branch_id=None, branch_name=None, old_file_name=None):
    try:
        _get_http_session().post(
            LOG_CHANGE_URL,
            json={
                "event_type": event_type,
                "file_name": file_name,
                "old_file_name": old_file_name,
                "folder_path": folder_path,
                "branch_id": branch_id,
                "branch_name": branch_name,
            },
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=(8, 15),
        )
    except Exception:
        _reset_http_session()


def log_file_change_async(event_type, file_name, folder_path=None, branch_id=None, branch_name=None, old_file_name=None):
    _log_pool.submit(log_file_change, event_type, file_name, folder_path, branch_id, branch_name, old_file_name)


def create_policy_record(upload_data):
    """pushPdfV10 upload-only döndüğü için kayıt oluşturmayı ayrı çağrıda yapar."""
    payload = {
        "file_url": upload_data.get("file_url"),
        "branch_id": upload_data.get("branch_id"),
        "branch_name": upload_data.get("branch_name", ""),
        "file_name": upload_data.get("file_name", ""),
        "folder_path": upload_data.get("folder_path", ""),
        "uploaded_by": upload_data.get("uploaded_by", "watcher-agent"),
    }
    for attempt in range(2):
        try:
            resp = _get_http_session().post(
                CREATE_URL,
                json=payload,
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=(12, 55),
            )
            if resp.status_code == 200:
                data = resp.json()
                if data.get("record_id") or data.get("success"):
                    return True
            if resp.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                _reset_http_session()
                time.sleep(2)
                continue
            with _print_lock:
                print(f"[WARN] createPolicyRecord {resp.status_code}: {resp.text[:200]}{CLEAR_LINE}", flush=True)
            return False
        except Exception as err:
            _reset_http_session()
            if attempt == 0:
                time.sleep(2)
                continue
            with _print_lock:
                print(f"[WARN] createPolicyRecord hatası: {err}{CLEAR_LINE}", flush=True)
            return False
    return False


def create_policy_record_async(upload_data, file_path, branch_id):
    """createPolicyRecord'u kontrollü arka plan kanalında çalıştırır (en fazla 2 iş birikir)."""
    _create_backpressure.acquire()

    def _bg():
        try:
            if create_policy_record(upload_data):
                clear_failed_file(file_path)
            else:
                mark_failed_file(file_path, branch_id, "create_failed")
        except Exception:
            mark_failed_file(file_path, branch_id, "create_failed")
        finally:
            _create_backpressure.release()

    fut = _create_record_pool.submit(_bg)
    with _pending_create_lock:
        _pending_create_futures[:] = [f for f in _pending_create_futures if not f.done()]
        _pending_create_futures.append(fut)


def _drain_pending_creates():
    """Toplu tarama sonunda arkadaki son kayıt isteklerinin tamamlanmasını bekler."""
    with _pending_create_lock:
        pending = list(_pending_create_futures)
        _pending_create_futures.clear()
    for fut in pending:
        try:
            fut.result(timeout=70)
        except Exception:
            pass


def upload_pdf_file(file_path, branch_id, branch_name="", _timeout_retry_count=0, seq=None):
    upload_name = to_upper_pdf_name(file_path)
    progress_label = ""
    try:
        if os.path.getsize(file_path) == 0:
            # Toplu taramada 0 byte bulut yer-tutucu dosyalar 30sn kuyruğu kilitlemesin (2sn kontrol yeterli);
            # canlı yeni dosya olayında process_file zaten öncesinde wait_for_file_ready çağırıyor.
            wait_for_file_ready(file_path, max_wait=2 if seq is not None else 15)
            try:
                still_empty = os.path.getsize(file_path) == 0
            except OSError:
                still_empty = True
            if still_empty:
                _empty_branch = f" [{branch_name}]" if branch_name else ""
                _empty_folder = str(Path(file_path).parent)
                with _print_lock:
                    print(f"\\r{BLUE}[⏭] Boş dosya, içerik henüz inmemiş (bekleniyor){_empty_branch} 📁 {_empty_folder} → {os.path.basename(file_path)}{RESET}{CLEAR_LINE}", flush=True)
                mark_failed_file(file_path, branch_id, "empty_file")
                return None

        folder = str(Path(file_path).parent)
        folder_display = os.path.basename(folder) or folder
        if seq is not None:
            current_index, total_count = seq, _upload_progress.get("total", 0)
        elif _timeout_retry_count == 0:
            current_index, total_count = increment_upload_progress()
        else:
            current_index, total_count = _upload_progress.get("current", 0), _upload_progress.get("total", 0)
        progress_label = f" [{total_count}-{current_index}]" if total_count > 0 else ""
        branch_label = f" [{branch_name}]" if branch_name else ""
        folder_label = f" 📁 {folder_display}"
        with _print_lock:
            print(f"\\r{YELLOW}[⏳]{progress_label} {upload_name}{branch_label}{folder_label}{RESET}{CLEAR_LINE}", end='', flush=True)

        _upload_t0 = time.time()
        endpoints = [PUSH_URL, PUSH_FALLBACK_URL]
        response = None
        _retry_count = 0
        for gw_attempt in range(3):
            target_url = endpoints[gw_attempt % 2]
            _wait_service_cooldown()
            with open(file_path, "rb") as file_handle:
                throttle_upload_request()
                response = _get_http_session().post(
                    target_url,
                    data={"branch_id": branch_id, "folder_path": folder},
                    files={"file": (upload_name, file_handle, "application/pdf")},
                    headers={"X-Watcher-Token": CONFIG["agent_token"]},
                    timeout=(12, 25),
                )
            if response.status_code not in (500, 502, 503, 504):
                break
            _retry_count += 1
            _reset_http_session()
            if gw_attempt < len(SERVICE_COOLDOWN_STEPS):
                wait_s = SERVICE_COOLDOWN_STEPS[gw_attempt]
                with _print_lock:
                    print(f"\\r{YELLOW}[⏳]{progress_label} {upload_name} → HTTP {response.status_code}, {wait_s}s bekleyip tekrar denenecek...{RESET}{CLEAR_LINE}", flush=True)
                _set_service_cooldown(wait_s, f"HTTP {response.status_code}")
        _upload_elapsed = time.time() - _upload_t0

        if response.status_code == 200:
            upload_data = response.json()
            _speed_tag = f" ({_upload_elapsed:.1f}s)" + (f" retry:{_retry_count}" if _retry_count else "")
            record_upload_timing(_upload_elapsed, _retry_count)
            if upload_data.get("record_id"):
                with _print_lock:
                    print(f"\\r{GREEN}[✓]{progress_label} {upload_name}{branch_label}{folder_label} ✓{_speed_tag}{RESET}{CLEAR_LINE}", flush=True)
                clear_failed_file(file_path)
                return True
            if upload_data.get("skipped"):
                with _print_lock:
                    print(f"\\r{BLUE}[⏭]{progress_label} {upload_name}{branch_label} zaten mevcut{_speed_tag}{RESET}{CLEAR_LINE}", flush=True)
                clear_failed_file(file_path)
                return True
            if not upload_data.get("file_url"):
                with _print_lock:
                    print(f"\\r{RED}[✗]{progress_label} {upload_name} file_url alınamadı{RESET}{CLEAR_LINE}", flush=True)
                mark_failed_file(file_path, branch_id, "no_file_url")
                return False

            # Kayıt + sunucu tarafı PDF okuma arka planda kontrollü kanalda ilerler
            create_policy_record_async(upload_data, file_path, branch_id)
            with _print_lock:
                print(f"\\r{GREEN}[✓]{progress_label} {upload_name}{branch_label}{folder_label} ✓{_speed_tag}{RESET}{CLEAR_LINE}", flush=True)
            return True

        with _print_lock:
            print(f"\\r{RED}[✗]{progress_label} {upload_name} HTTP {response.status_code}{RESET}{CLEAR_LINE}", flush=True)
            print(response.text[:200], flush=True)
        mark_failed_file(file_path, branch_id, f"http_{response.status_code}")
        return False
    except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as timeout_err:
        # Takılan soketi derhal kapat, 20sn tüm sistemi dondurmadan 1.5sn sonra temiz oturumla tekrar dene
        _reset_http_session()
        if _timeout_retry_count < 3:
            with _print_lock:
                print(f"\\r{YELLOW}[⏱]{progress_label} {upload_name} bağlantı yenileniyor ({_timeout_retry_count + 1}/3)...{RESET}{CLEAR_LINE}", end='', flush=True)
            time.sleep(1.5 * (_timeout_retry_count + 1))
            return upload_pdf_file(file_path, branch_id, branch_name, _timeout_retry_count=_timeout_retry_count + 1, seq=seq)
        with _print_lock:
            print(f"\\r{YELLOW}[⏱]{progress_label} {upload_name} zaman aşımı (3x denendi, 5dk sonra tekrar){RESET}{CLEAR_LINE}", flush=True)
        mark_failed_file(file_path, branch_id, "timeout")
        return False
    except Exception as error:
        _reset_http_session()
        with _print_lock:
            print(f"\\r{RED}[✗] {os.path.basename(file_path)} hata: {error}{RESET}{CLEAR_LINE}", flush=True)
        mark_failed_file(file_path, branch_id, str(error))
        return False


DEBOUNCE_SECONDS = 120  # Dosya oluşturulduktan sonra yükleme öncesi bekleme süresi (2 dakika)
RENAME_DEBOUNCE_SECONDS = 30  # Rename sonrası bekleme süresi (düzeltme olabilir)

# Bulk upload modu: bekleyen dosya varsa event handler debounce'unu kapat.
# Tarama bittiğinde (pending = 0) otomatik tekrar açılır.
_bulk_upload_mode = False


def _get_debounce_seconds():
    """Bulk upload sırasında debounce'u devre dışı bırak, normalde 120sn."""
    return 0 if _bulk_upload_mode else DEBOUNCE_SECONDS


_watcher_ready_at = None  # Initial scan tamamlandıktan sonra event handler'lar aktif olur
_update_restart_requested = False  # Periyodik taramada yeni sürüm inerse ana döngü aynı pencerede yeniden başlatır

class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, branch_id, branch_name=""):
        self.branch_id = branch_id
        self.branch_name = branch_name
        self.processing = set()
        self.last_processed_signature = {}
        self._debounce_timers = {}  # path -> threading.Timer
        self._debounce_lock = threading.Lock()

    def _is_ready(self):
        """Initial scan bitmeden gelen event'leri yok say."""
        return _watcher_ready_at is not None and time.time() >= _watcher_ready_at

    def _cancel_debounce(self, file_path):
        """Bekleyen debounce timer'ı iptal et."""
        resolved = str(Path(file_path).resolve())
        with self._debounce_lock:
            timer = self._debounce_timers.pop(resolved, None)
            if timer:
                timer.cancel()
                print(f"[DEBOUNCE] İptal edildi: {os.path.basename(file_path)} (isim değişikliği bekleniyor)", flush=True)
                return True
        return False

    def _schedule_upload(self, file_path, delay=None, reason="isim değişikliği olabilir"):
        """Dosya yüklemesini belirtilen süre sonra planla. İsim değişirse iptal olur."""
        wait_seconds = delay if delay is not None else _get_debounce_seconds()
        resolved = str(Path(file_path).resolve())
        with self._debounce_lock:
            # Mevcut timer varsa iptal et (tekrar tetiklenmiş olabilir)
            old_timer = self._debounce_timers.pop(resolved, None)
            if old_timer:
                old_timer.cancel()

            def do_upload():
                with self._debounce_lock:
                    self._debounce_timers.pop(resolved, None)
                # Dosya hâlâ aynı yolda mı kontrol et (rename olmadıysa)
                if os.path.exists(resolved):
                    print(f"[DEBOUNCE] Bekleme sona erdi, yükleniyor: {os.path.basename(file_path)}", flush=True)
                    self.process_file(file_path)
                else:
                    print(f"[DEBOUNCE] Dosya artık mevcut değil (rename/silme): {os.path.basename(file_path)}", flush=True)

            timer = threading.Timer(wait_seconds, do_upload)
            timer.daemon = True
            self._debounce_timers[resolved] = timer
            timer.start()
            _folder = os.path.basename(str(Path(file_path).parent)) or ""
            _bp = " | ".join([p for p in [self.branch_name, _folder] if p])
            _bp = f"[{_bp}] " if _bp else ""
            print(f"[DEBOUNCE] {wait_seconds}s bekleniyor: {_bp}{os.path.basename(file_path)} ({reason})", flush=True)

    def process_file(self, file_path):
        normalized_file_path = str(Path(file_path).resolve())
        if normalized_file_path in self.processing:
            return

        self.processing.add(normalized_file_path)
        try:
            if not wait_for_file_ready(normalized_file_path):
                print(f"[WARN] Dosya hazır olmadı: {os.path.basename(normalized_file_path)}", flush=True)
                mark_failed_file(normalized_file_path, self.branch_id, "file_not_ready")
                return

            current_signature = get_file_signature(normalized_file_path)
            if self.last_processed_signature.get(normalized_file_path) == current_signature:
                return

            # CACHE KONTROLÜ: Dosya zaten cache'de aynı imza ile varsa yüklemeye gerek yok
            # Bu, watcher başlangıcında modified event'lerinin gereksiz yüklemeye yol açmasını önler
            scan_cache = load_scan_cache()
            if scan_cache.get(normalized_file_path) == current_signature:
                print(f"[SKIP] Cache'de mevcut, yükleme atlandı: {os.path.basename(normalized_file_path)}", flush=True)
                self.last_processed_signature[normalized_file_path] = current_signature
                return

            if upload_pdf_file(normalized_file_path, self.branch_id, self.branch_name):
                self.last_processed_signature[normalized_file_path] = current_signature
                # Yükleme başarılı, cache'e ekle (oku-değiştir-yaz tek kilit altında)
                with _state_file_lock:
                    scan_cache = load_scan_cache()
                    scan_cache[normalized_file_path] = current_signature
                    save_scan_cache(scan_cache)
        finally:
            self.processing.discard(normalized_file_path)

    def _is_already_synced(self, file_path):
        """Dosya cache'de aynı imzayla varsa True döner — sahte/duplicate event'leri filtrelemek için."""
        try:
            resolved = str(Path(file_path).resolve())
            if not os.path.exists(resolved):
                return False
            current_sig = get_file_signature(resolved)
            cache = load_scan_cache()
            return cache.get(resolved) == current_sig
        except Exception:
            return False

    def on_created(self, event):
        if event.is_directory or not event.src_path.lower().endswith(".pdf"):
            return
        if not self._is_ready():
            return
        if self._is_already_synced(event.src_path):
            # Yandex.Disk gibi cloud sync araçları başlangıçta tüm dosyaları "yeni" olarak gösterir
            return
        log_file_change("created", to_upper_pdf_name(event.src_path), folder_path=str(Path(event.src_path).parent), branch_id=self.branch_id, branch_name=self.branch_name)
        # Hemen yükleme — debounce ile bekle (isim değişikliği olabilir)
        self._schedule_upload(event.src_path)

    def on_modified(self, event):
        if event.is_directory or not event.src_path.lower().endswith(".pdf"):
            return
        if not self._is_ready():
            return
        if self._is_already_synced(event.src_path):
            # Cache'de aynı imzayla mevcut — sahte modify event'i (cloud sync, antivirus tarama vb.)
            return
        # modified olayında da debounce uygula — bazı programlar dosyayı önce boş oluşturup
        # sonra yazdığı için on_created yerine on_modified tetiklenebilir
        resolved = str(Path(event.src_path).resolve())
        with self._debounce_lock:
            if resolved in self._debounce_timers:
                # Debounce zaten bekliyor (created veya önceki modified'dan), atla
                return
        # Henüz debounce yoksa başlat
        self._schedule_upload(event.src_path)

    def on_moved(self, event):
        if event.is_directory:
            return
        if not self._is_ready():
            return
        src_is_pdf = event.src_path.lower().endswith(".pdf")
        dest_is_pdf = event.dest_path.lower().endswith(".pdf")

        # KLASÖR TAŞINMASI: Dosya adı aynı, sadece klasör değişti → kaydı koru.
        # Klasör adı değişince watchdog her dosya için on_moved tetikler; normalde
        # eski kaydı silip yenisini yükler. Ama dosya adı aynıysa bu tüm poliçeleri
        # gereksiz silip yeniden yükler. Bunun yerine kaydı koru, sadece cache'i güncelle.
        if src_is_pdf and dest_is_pdf:
            src_name = to_upper_pdf_name(event.src_path)
            dest_name = to_upper_pdf_name(event.dest_path)
            if src_name == dest_name:
                was_debounced = self._cancel_debounce(event.src_path)
                resolved_src = str(Path(event.src_path).resolve())
                resolved_dest = str(Path(event.dest_path).resolve())
                cache = load_scan_cache()
                if was_debounced:
                    # Daha önce yüklenmemişti — yeni yolda yükle
                    if resolved_src in cache:
                        cache[resolved_dest] = cache.pop(resolved_src)
                        save_scan_cache(cache)
                    clear_failed_file(event.src_path)
                    print(f"[FOLDER-MOVE] Klasör değişti, bekleyen yüklemeye devam: {dest_name}", flush=True)
                    self._schedule_upload(event.dest_path, delay=RENAME_DEBOUNCE_SECONDS, reason="klasör taşındı")
                else:
                    # Zaten sunucuda — kaydı koru, sadece cache yolunu güncelle
                    if resolved_src in cache:
                        cache[resolved_dest] = cache.pop(resolved_src)
                        save_scan_cache(cache)
                    clear_failed_file(event.src_path)
                    print(f"[FOLDER-MOVE] Klasör değişti, kayıt korundu: {dest_name}", flush=True)
                log_file_change("renamed", dest_name, folder_path=str(Path(event.dest_path).parent), branch_id=self.branch_id, branch_name=self.branch_name, old_file_name=src_name)
                return

        # Eski yoldaki debounce timer'ı iptal et (dosya yüklenmesin, ismi değişti)
        was_debounced = False
        if src_is_pdf:
            was_debounced = self._cancel_debounce(event.src_path)

        # Eski PDF kaydını sunucudan sil (sadece debounce yoksa, yani daha önce yüklenmişse)
        if src_is_pdf and not was_debounced:
            old_name = to_upper_pdf_name(event.src_path)
            try:
                print(f"[RENAME] Eski kayıt siliniyor: {old_name}", flush=True)
                throttle_upload_request()
                resp = requests.post(
                    DELETE_FILE_URL,
                    json={"file_name": old_name},
                    headers={"X-Watcher-Token": CONFIG["agent_token"]},
                    timeout=30,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if data.get("deleted"):
                        print(f"[OK] Eski kayıt silindi: {old_name}", flush=True)
                    else:
                        print(f"[INFO] Eski kayıt bulunamadı: {old_name}", flush=True)
                else:
                    print(f"[WARN] Eski kayıt silinemedi: {resp.status_code}", flush=True)
            except Exception as err:
                print(f"[WARN] Eski kayıt silme hatası: {err}", flush=True)
        elif was_debounced:
            print(f"[RENAME] Debounce iptal edildi, sunucuya hiç yüklenmemişti: {to_upper_pdf_name(event.src_path)}", flush=True)

        if src_is_pdf:
            clear_failed_file(event.src_path)
            # Cache'den eski yolu temizle
            resolved_src = str(Path(event.src_path).resolve())
            cache = load_scan_cache()
            if resolved_src in cache:
                del cache[resolved_src]
                save_scan_cache(cache)

        # Yeni PDF'yi yükle — kısa debounce ile (kullanıcı ismi tekrar düzeltebilir)
        if dest_is_pdf:
            old_name = to_upper_pdf_name(event.src_path) if src_is_pdf else None
            log_file_change("renamed", to_upper_pdf_name(event.dest_path), folder_path=str(Path(event.dest_path).parent), branch_id=self.branch_id, branch_name=self.branch_name, old_file_name=old_name)
            print(f"[RENAME] Yeni dosya {RENAME_DEBOUNCE_SECONDS}s sonra yüklenecek: {to_upper_pdf_name(event.dest_path)}", flush=True)
            self._schedule_upload(event.dest_path, delay=RENAME_DEBOUNCE_SECONDS, reason="rename sonrası düzeltme olabilir")

    def on_deleted(self, event):
        if event.is_directory or not event.src_path.lower().endswith(".pdf"):
            return
        if not self._is_ready():
            return
        deleted_name = to_upper_pdf_name(event.src_path)
        # Debounce bekleyen yüklemeyi iptal et — dosya silindiyse yüklemeye gerek yok
        was_debounced = self._cancel_debounce(event.src_path)
        if was_debounced:
            print(f"[DELETE] Debounce iptal edildi, sunucuya hiç yüklenmemişti: {deleted_name}", flush=True)
            clear_failed_file(event.src_path)
            resolved = str(Path(event.src_path).resolve())
            cache = load_scan_cache()
            if resolved in cache:
                del cache[resolved]
                save_scan_cache(cache)
            log_file_change("deleted", deleted_name, folder_path=str(Path(event.src_path).parent), branch_id=self.branch_id, branch_name=self.branch_name)
            return
        log_file_change("deleted", deleted_name, folder_path=str(Path(event.src_path).parent), branch_id=self.branch_id, branch_name=self.branch_name)
        print(f"[DELETE] Dosya silindi, kayıt kaldırılıyor: {deleted_name}", flush=True)
        try:
            throttle_upload_request()
            resp = requests.post(
                DELETE_FILE_URL,
                json={"file_name": deleted_name},
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=30,
            )
            if resp.status_code == 200:
                data = resp.json()
                if data.get("deleted"):
                    print(f"[OK] Kayıt silindi: {deleted_name}", flush=True)
                else:
                    print(f"[INFO] Kayıt bulunamadı: {deleted_name}", flush=True)
            else:
                print(f"[WARN] Kayıt silinemedi: {resp.status_code}", flush=True)
        except Exception as err:
            print(f"[WARN] Silme hatası: {err}", flush=True)
        # Cache ve failed queue temizliği
        clear_failed_file(event.src_path)
        resolved = str(Path(event.src_path).resolve())
        cache = load_scan_cache()
        if resolved in cache:
            del cache[resolved]
            save_scan_cache(cache)


${WATCHER_SCAN_SECTION}


def is_yandex_ready_for_scan(watched_folders):
    """Yandex Disk kontrolü kaldırıldı — her zaman tarama yapılır."""
    return True, "Yandex kontrolü devre dışı"


def run_periodic_scan(watched_folders, folder_branch_map, branch_name_map, stop_event):
    global _periodic_scan_counter
    while not stop_event.wait(PERIODIC_SCAN_INTERVAL_SECONDS):
        _periodic_scan_counter += 1
        should_verify = (_periodic_scan_counter % CACHE_VERIFY_EVERY_N_SCANS == 0)
        should_reverse_sync = (_periodic_scan_counter % REVERSE_SYNC_EVERY_N_SCANS == 0)
        if _periodic_scan_counter % 2 == 0:
            if check_for_update(restart_immediately=False):
                stop_event.set()
                break
        print(f"[INFO] Periyodik mini tarama başlatılıyor... (#{_periodic_scan_counter}){' [REVERSE-SYNC]' if should_reverse_sync else ''}", flush=True)
        try:
            scan_and_sync(watched_folders, folder_branch_map, branch_name_map=branch_name_map, is_initial=should_reverse_sync, verify_cache=should_verify)
        except Exception as _pscan_err:
            print(f"[WARN] Periyodik tarama hata verdi ama watcher devam ediyor: {_pscan_err}", flush=True)


def main():
    print("=" * 60, flush=True)
    print("PoliçeVeri PDF Watcher - Başlatılıyor", flush=True)
    print(f"Sürüm: {WATCHER_VERSION}", flush=True)
    print("=" * 60, flush=True)

    # Başlangıçta yeni bir sürüm varsa otomatik kur ve yeniden başlat.
    check_for_update()

    config_data = load_config()
    if not config_data:
        print("[ERROR] Yapılandırma yüklenemedi. 60 saniye sonra tekrar denenecek...", flush=True)
        # Sunucu geçici hata verirse watcher kapanmasın — tekrar dene
        while not config_data:
            time.sleep(60)
            config_data = load_config()
        print("[OK] Yapılandırma alındı, devam ediliyor.", flush=True)

    # Sürüm kontrolü
    latest_version = config_data.get("latest_version", "")
    if latest_version and latest_version != WATCHER_VERSION:
        print("", flush=True)
        print("!" * 60, flush=True)
        print(f"  ⚠️  YENİ SÜRÜM MEVCUT: {latest_version}", flush=True)
        print(f"  📌  Mevcut sürüm:       {WATCHER_VERSION}", flush=True)
        print(f"  🔗  Lütfen uygulamadan yeni watcher.py dosyasını indirin.", flush=True)
        print("!" * 60, flush=True)
        print("", flush=True)
    else:
        print(f"[OK] Sürüm güncel: {WATCHER_VERSION}", flush=True)

    observer = Observer()
    watched_folders = []
    folder_branch_map = {}
    branch_name_map = {}

    for branch in config_data.get("branches", []):
        branch_name = branch.get("name", "Bilinmeyen")
        branch_id = branch.get("id")
        branch_name_map[branch_id] = branch_name
        for raw_folder_path in branch.get("folder_paths", []):
            # ~ ile başlayan ancak ~/ veya ~\ olmayan yolları (örn: ~Yandex.Disk) düzelt
            if raw_folder_path.startswith("~") and not (raw_folder_path.startswith("~/") or raw_folder_path.startswith("~\\\\")):
                raw_folder_path = "~/" + raw_folder_path[1:]
                
            # ~ veya %USERPROFILE% gibi bilgisayara özel değişkenleri otomatik genişlet
            folder_path = os.path.expandvars(os.path.expanduser(raw_folder_path))
            # Slashes'ları Windows standartlarına uydur
            folder_path = os.path.normpath(folder_path)

            # ~ ile başlayan yol kullanıcı klasöründe bulunamadıysa, göreli kısmı
            # tüm sürücü harflerinde otomatik ara (Google Drive bir bilgisayarda C:\Users
            # altında, başka bilgisayarda G:\ / H:\ gibi sürücü harfinde bağlı olabilir).
            is_tilde = raw_folder_path.startswith("~/") or raw_folder_path.startswith("~\\\\")
            if is_tilde and not os.path.exists(folder_path):
                relative_part = os.path.normpath(raw_folder_path[2:])  # "~/" veya "~\\" sonrası
                found_alt = None
                # Önce yaygın sürücü harfleri, sonra tüm A-Z
                for drive_letter in list("GHDECFIJKLMNOPQRSTUVWXYZ"):
                    candidate = os.path.join(drive_letter + ":\\\\", relative_part)
                    if os.path.exists(candidate):
                        found_alt = candidate
                        break
                if found_alt:
                    print(f"[INFO] '{raw_folder_path}' kullanıcı klasöründe yok; otomatik bulundu: '{found_alt}'", flush=True)
                    folder_path = os.path.normpath(found_alt)

            if not os.path.exists(folder_path):
                global _missing_folder_count
                _missing_folder_count += 1
                print(f"[WARN] Klasör bulunamadı: '{folder_path}'", flush=True)
                print(f"       Girdiğiniz adres: '{raw_folder_path}'", flush=True)
                print(f"       Lütfen girdiğiniz adresin bilgisayarınızda tam olarak bu klasör yoluna denk geldiğinden emin olun.", flush=True)
                # TANI: Yolun hangi noktaya kadar mevcut olduğunu bul ve o klasörün içeriğini göster
                try:
                    probe = Path(folder_path)
                    existing_parent = None
                    for candidate in [probe, *probe.parents]:
                        if candidate.exists():
                            existing_parent = candidate
                            break
                    if existing_parent is not None and str(existing_parent) != folder_path:
                        print(f"       ↳ Mevcut olan en yakın üst klasör: '{existing_parent}'", flush=True)
                        try:
                            entries = sorted([e.name for e in os.scandir(existing_parent) if e.is_dir()])
                            if entries:
                                shown = entries[:20]
                                print(f"       ↳ Bu klasörün içindeki alt klasörler ({len(entries)} adet):", flush=True)
                                for entry_name in shown:
                                    print(f"           • {entry_name}", flush=True)
                                if len(entries) > 20:
                                    print(f"           ... ve {len(entries) - 20} klasör daha", flush=True)
                                print(f"       ↳ Doğru klasör adını yukarıdaki listeden bulup şube ayarındaki yolu düzeltin.", flush=True)
                            else:
                                print(f"       ↳ Bu klasörün içinde hiç alt klasör yok.", flush=True)
                        except Exception:
                            pass
                    else:
                        # Yolun kökü bile yok — genelde yanlış sürücü harfi (örn: G: bu bilgisayarda yok)
                        drive = os.path.splitdrive(folder_path)[0]
                        if drive:
                            print(f"       ↳ '{drive}' sürücüsü bu bilgisayarda bulunamadı. Google Drive/Yandex farklı bir harfte olabilir (örn: C:, D:, H:).", flush=True)
                        print(r"       ↳ Kullanıcı-bağımsız yollar için başına ~\ ekleyebilirsiniz (örn: ~\Ortak Drive'lar\...).", flush=True)
                except Exception:
                    pass
                continue

            normalized_folder = normalize_path(folder_path)
            folder_branch_map[normalized_folder] = branch_id
            observer.schedule(PDFEventHandler(branch_id, branch_name), folder_path, recursive=True)
            watched_folders.append(folder_path)
            print(f"[WATCH] {folder_path} [{branch_name}]", flush=True)

    if not watched_folders:
        print("\\n[WARN] İzlenecek klasör henüz erişilebilir değil (Google Drive/Yandex bağlanıyor olabilir).", flush=True)
        print("       Watcher kapanmayacak; 60 saniye sonra klasörler aynı pencerede yeniden kontrol edilecek...", flush=True)
        time.sleep(60)
        _restart_watcher(Path(__file__).resolve())

    import socket as _socket
    watcher_id = _socket.gethostname()
    send_heartbeat(watcher_id, len(watched_folders), None)

    try:
        # Başlangıçta yeni dosyaları önce yükle; büyük önbellek/sunucu doğrulaması periyodik turda yapılır.
        scan_and_sync(watched_folders, folder_branch_map, branch_name_map=branch_name_map, is_initial=True, fast_startup=True)
    except Exception as _scan_err:
        # İlk tarama tek bir dosya/erişim hatasıyla çökmesin — logla ve izlemeye devam et
        import traceback as _tb
        print(f"[WARN] Başlangıç taraması hata verdi ama watcher devam ediyor: {_scan_err}", flush=True)
        print(_tb.format_exc(), flush=True)

    # Initial scan tamamlandı — event handler'ları aktif et
    # 5 saniye gecikme: filesystem'in henüz tetiklediği geç event'leri de yok say
    global _watcher_ready_at
    _watcher_ready_at = time.time() + 5
    print(f"[INFO] Event handler'lar 5 saniye sonra aktif olacak (geç gelen başlangıç event'leri yok sayılıyor)", flush=True)

    observer.start()
    stop_event = threading.Event()
    periodic_scan_thread = threading.Thread(
        target=run_periodic_scan,
        args=(watched_folders, folder_branch_map, branch_name_map, stop_event),
        daemon=True,
    )
    periodic_scan_thread.start()

    heartbeat_thread = threading.Thread(
        target=run_heartbeat_loop,
        args=(watcher_id, watched_folders, stop_event),
        daemon=True,
    )
    heartbeat_thread.start()

    print(f"\\n[OK] {len(watched_folders)} klasör izleniyor...", flush=True)
    print("Çıkmak için CTRL+C tuşuna basın.\\n", flush=True)

    try:
        while not _update_restart_requested:
            time.sleep(1)
        observer.stop()
    except KeyboardInterrupt:
        print("\\n[INFO] Kapatılıyor...", flush=True)
        observer.stop()
    except Exception as error:
        print(f"\\n[ERROR] Beklenmedik hata: {error}", flush=True)
        observer.stop()
    finally:
        stop_event.set()
        try:
            observer.join()
        except Exception:
            pass
        if _update_restart_requested:
            _restart_watcher(Path(__file__).resolve())
        print("[OK] Script durduruldu.", flush=True)
        try:
            input("Pencereyi kapatmak için Enter'a basın...")
        except (EOFError, KeyboardInterrupt):
            pass


if __name__ == "__main__":
    import traceback as _traceback
    _exit_reason = "normal"
    _exit_detail = ""
    try:
        main()
        _exit_reason = "main_returned"
    except SystemExit as _se:
        _exit_reason = "sys_exit"
        _exit_detail = f"exit code: {_se.code}"
    except KeyboardInterrupt:
        _exit_reason = "ctrl_c"
    except BaseException as _err:
        _exit_reason = "exception"
        _exit_detail = f"{type(_err).__name__}: {_err}\\n{_traceback.format_exc()}"

    # HER DURUMDA hatayı disk'e yaz — pencere kapansa bile log kalır
    try:
        log_path = Path(__file__).with_name("watcher_crash.log")
        with open(log_path, "a", encoding="utf-8") as _lf:
            _lf.write(f"\\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} ===\\n")
            _lf.write(f"Exit reason: {_exit_reason}\\n")
            if _exit_detail:
                _lf.write(f"Detail: {_exit_detail}\\n")
    except Exception:
        pass

    # Ekrana göster
    print("\\n" + "!" * 60, flush=True)
    print(f"[WATCHER DURDU] Sebep: {_exit_reason}", flush=True)
    if _exit_detail:
        print(_exit_detail, flush=True)
    print("!" * 60, flush=True)
    print("\\nLog dosyasi: watcher_crash.log", flush=True)
    print("Pencereyi kapatmak icin bu pencereye tiklayip ENTER tusuna basin.", flush=True)

    # Pencerenin kapanmasını engelle — sonsuz döngüde bekle
    # input() bazen Windows'ta hata verebiliyor, bu yüzden time.sleep ile bekliyoruz
    while True:
        try:
            input()
            break
        except (EOFError, KeyboardInterrupt):
            # input başarısızsa sonsuza kadar uyu — pencere açık kalır
            try:
                time.sleep(3600)
            except Exception:
                pass
`;
}