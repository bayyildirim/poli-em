// Watcher.py script content - maintained as a JS string for download
const STORAGE_KEY = 'watcher_version';
const DEFAULT_VERSION = 'watcher-v2026.03.30-4';

function loadWatcherVersion() {
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored || DEFAULT_VERSION;
  }
  return DEFAULT_VERSION;
}

export let WATCHER_VERSION = loadWatcherVersion();

export function incrementWatcherVersion() {
  const match = WATCHER_VERSION.match(/watcher-v(\d+)\.(\d+)\.(\d+)-(\d+)/);
  if (match) {
    const [, year, month, day, build] = match;
    const newBuild = String(parseInt(build, 10) + 1);
    WATCHER_VERSION = `watcher-v${year}.${month}.${day}-${newBuild}`;
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, WATCHER_VERSION);
    }
  }
  return WATCHER_VERSION;
}

export function getWatcherScriptContent() {
  return `#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve senkronizasyon scripti
Sürüm: ${WATCHER_VERSION}
Bilgisayarınızda arka planda çalışır ve belirlediğiniz klasörleri izler.
"""

import os
import sys
import json
import requests
import time
import threading
from collections import Counter
from pathlib import Path
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler, DirModifiedEvent

CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "AGENT_SECRET_TOKEN_BURAYA_YAZ",
}

PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdf"
SYNC_URL = "https://pdf-pulse-track.base44.app/api/functions/syncFolderWithDatabase"
SERVER_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getServerFiles"
HEARTBEAT_URL = "https://pdf-pulse-track.base44.app/api/functions/watcherHeartbeat"
GET_EXISTING_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getExistingFileNames"
WATCHER_VERSION = "${WATCHER_VERSION}"
HEARTBEAT_INTERVAL = 60
CACHE_FILE = Path(__file__).with_name("watcher_scan_cache.json")
REQUEST_GAP_SECONDS = 2.5
_request_lock = threading.Lock()
_last_request_at = 0.0


def normalize_path(path):
    return str(Path(path).resolve()).lower()


def normalize_filename(name):
    return str(name).strip().lower()


def to_title_case(name):
    return str(name).strip().upper()


def throttle_upload_request():
    global _last_request_at
    with _request_lock:
        now = time.monotonic()
        wait_seconds = REQUEST_GAP_SECONDS - (now - _last_request_at)
        if wait_seconds > 0:
            time.sleep(wait_seconds)
        _last_request_at = time.monotonic()


def wait_for_file_ready(file_path, max_wait=10):
    last_size = 0
    stable_count = 0
    start = time.time()
    while time.time() - start < max_wait:
        try:
            current_size = os.path.getsize(file_path)
            if current_size == last_size and current_size > 0:
                stable_count += 1
                if stable_count >= 4:
                    return True
            else:
                stable_count = 0
            last_size = current_size
            time.sleep(0.5)
        except:
            return False
    return False


class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, branch_id):
        self.branch_id = branch_id
        self.processing = set()

    def on_created(self, event):
        if event.is_directory or not event.src_path.lower().endswith('.pdf'):
            return

        file_path = event.src_path
        if file_path in self.processing:
            return

        self.processing.add(file_path)
        if not wait_for_file_ready(file_path):
            print(f"[WARN] Dosya yazılması timeout: {os.path.basename(file_path)}")
            self.processing.discard(file_path)
            return

        try:
            self.upload_pdf(file_path)
        finally:
            self.processing.discard(file_path)

    def on_moved(self, event):
        if event.is_directory or not event.dest_path.lower().endswith('.pdf'):
            return

        dest_path = event.dest_path
        if dest_path in self.processing:
            return

        self.processing.add(dest_path)
        time.sleep(2)

        try:
            old_name = os.path.basename(event.src_path)
            new_name = os.path.basename(dest_path)
            print(f"[RENAME/MOVE] {old_name} → {new_name}")
            if self.update_file_record(old_name, new_name):
                return
            print("[FALLBACK] Update başarısız, eski kayıt siliniyor ve yeni yükleniyor...")
            if self.delete_file_record(old_name):
                self.upload_pdf(dest_path)
        finally:
            self.processing.discard(dest_path)

    def on_deleted(self, event):
        if event.is_directory or not event.src_path.lower().endswith('.pdf'):
            return
        file_name = os.path.basename(event.src_path)
        print(f"[DELETE] {file_name} silindi")
        self.delete_file_record(file_name)

    def update_file_record(self, old_file_name, new_file_name):
        try:
            response = requests.post(
                "https://pdf-pulse-track.base44.app/api/functions/updateFileRecord",
                json={"old_file_name": old_file_name, "new_file_name": new_file_name},
                headers={"X-Watcher-Token": CONFIG['agent_token']},
                timeout=30
            )
            return response.status_code == 200
        except Exception as e:
            print(f"[ERROR] updateFileRecord: {str(e)}")
            return False

    def delete_file_record(self, file_name):
        try:
            response = requests.post(
                "https://pdf-pulse-track.base44.app/api/functions/deleteFileRecord",
                json={"file_name": file_name},
                headers={"X-Watcher-Token": CONFIG['agent_token']},
                timeout=30
            )
            return response.status_code == 200
        except Exception as e:
            print(f"[ERROR] deleteFileRecord: {str(e)}")
            return False

    def upload_pdf(self, file_path):
        return upload_pdf_file(file_path, self.branch_id)


def upload_pdf_file(file_path, branch_id):
    try:
        file_size = os.path.getsize(file_path)
        if file_size == 0:
            print(f"[SKIP] Boş dosya: {file_path}")
            return False

        file_name = os.path.basename(file_path)
        file_name = to_title_case(file_name.replace('.pdf', '')) + '.pdf'
        print(f"[UPLOAD] {file_name} ({file_size / 1024 / 1024:.1f} MB)")

        with open(file_path, 'rb') as f:
            files = {'file': (file_name, f, 'application/pdf')}
            data = {'branch_id': branch_id}
            throttle_upload_request()
            response = requests.post(
                PUSH_URL,
                data=data,
                files=files,
                headers={'X-Watcher-Token': CONFIG['agent_token']},
                timeout=60
            )

        if response.status_code == 200:
            print(f"[OK] {file_name} başarıyla yüklendi")
            return True

        print(f"[ERROR] {file_name} yüklenemedi: {response.status_code}")
        return False
    except Exception as e:
        print(f"[ERROR] {file_path} işlenirken hata: {e}")
        return False


def load_config():
    try:
        print("[INFO] Sunucudan yapılandırma indiriliyor...")
        response = requests.get(
            CONFIG['config_url'],
            headers={'X-Watcher-Token': CONFIG['agent_token']},
            timeout=45
        )
        if response.status_code == 200:
            config_data = response.json()
            print(f"[OK] {len(config_data.get('branches', []))} şube bulundu")
            return config_data
        print(f"[ERROR] Yapılandırma indirilemedi: {response.status_code}")
        print(response.text[:200])
        return None
    except Exception as e:
        print(f"[ERROR] Yapılandırma indirme hatası: {e}")
        return None


def main():
    print("=" * 60)
    print("PoliçeVeri PDF Watcher - Başlatılıyor")
    print(f"Sürüm: {WATCHER_VERSION}")
    print("=" * 60)

    config_data = load_config()
    if not config_data:
        print("\n[ERROR] Yapılandırma yüklenemedi. Lütfen CONFIG değerlerini kontrol edin.")
        sys.exit(1)

    observer = Observer()
    watched_folders = []

    for branch in config_data.get('branches', []):
        branch_name = branch.get('name', 'Bilinmeyen')
        branch_id = branch.get('id')
        for folder_path in branch.get('folder_paths', []):
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path} ({branch_name})")
                continue
            observer.schedule(PDFEventHandler(branch_id), folder_path, recursive=True)
            watched_folders.append(folder_path)
            print(f"[WATCH] {folder_path}")

    if not watched_folders:
        print("\n[ERROR] İzlenecek klasör bulunamadı.")
        sys.exit(1)

    observer.start()
    print(f"\n[OK] {len(watched_folders)} klasör izleniyor...")
    print("Çıkmak için CTRL+C tuşuna basın.\n")

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n[INFO] Kapatılıyor...")
        observer.stop()
    finally:
        observer.join()
        print("[OK] Script durduruldu.")


if __name__ == '__main__':
    main()
`;
}