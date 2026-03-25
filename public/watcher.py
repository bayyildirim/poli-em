"""
PoliçeVeri - Otomatik PDF Yükleyici
Klasörleri izler, yeni PDF dosyalarını otomatik sisteme gönderir.

Kurulum:
  pip install watchdog requests

Kullanım:
  python watcher.py
"""

import os
import time
import base64
import requests
import logging
from pathlib import Path
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

# ─────────────────────────────────────────────
# BURAYA KENDİ BİLGİLERİNİZİ GİRİN
CONFIG = {
    "config_url": "https://api.base44.com/api/apps/APP_ID/functions/getWatcherConfig",
    "agent_token": "BURAYA-AGENT-SECRET-TOKEN",
}
# ─────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S"
)
log = logging.getLogger(__name__)

PUSH_URL = None   # API'den alınacak
processed = set() # Aynı dosyayı tekrar göndermemek için


def fetch_branches():
    """API'den güncel şube ve klasör listesini çek."""
    try:
        resp = requests.get(
            CONFIG["config_url"],
            headers={"x-agent-token": CONFIG["agent_token"]},
            timeout=10
        )
        resp.raise_for_status()
        data = resp.json()
        return data.get("branches", [])
    except Exception as e:
        log.error(f"Şube listesi alınamadı: {e}")
        return []


def build_push_url():
    """pushPdf fonksiyon URL'sini config_url'den türet."""
    base = CONFIG["config_url"].rsplit("/", 1)[0]
    return base + "/pushPdf"


def send_pdf(file_path, branch_id, branch_name):
    """PDF dosyasını API'ye gönder."""
    global PUSH_URL
    if PUSH_URL is None:
        PUSH_URL = build_push_url()

    try:
        with open(file_path, "rb") as f:
            content = base64.b64encode(f.read()).decode("utf-8")

        resp = requests.post(
            PUSH_URL,
            json={
                "branch_id": branch_id,
                "file_name": Path(file_path).name,
                "file_content": content,
            },
            headers={"x-agent-token": CONFIG["agent_token"]},
            timeout=30
        )

        if resp.status_code == 200:
            log.info(f"✅ Gönderildi: {Path(file_path).name} → {branch_name}")
        elif resp.status_code == 409:
            log.info(f"⏭️  Zaten var: {Path(file_path).name}")
        else:
            log.error(f"❌ Hata ({resp.status_code}): {Path(file_path).name} — {resp.text[:200]}")

    except Exception as e:
        log.error(f"❌ Gönderilemedi: {Path(file_path).name} — {e}")


class PDFHandler(FileSystemEventHandler):
    def __init__(self, branch_id, branch_name):
        self.branch_id = branch_id
        self.branch_name = branch_name

    def on_created(self, event):
        if event.is_directory:
            return
        path = event.src_path
        if path.lower().endswith(".pdf") and path not in processed:
            time.sleep(1)  # Dosyanın yazılmasını bekle
            processed.add(path)
            log.info(f"📄 Yeni PDF: {Path(path).name} ({self.branch_name})")
            send_pdf(path, self.branch_id, self.branch_name)


def main():
    log.info("🚀 PoliçeVeri Watcher başlıyor...")
    log.info("📡 Şube listesi API'den çekiliyor...")

    branches = fetch_branches()
    if not branches:
        log.error("Hiç şube bulunamadı. CONFIG'i kontrol edin.")
        return

    observers = []
    watched = 0

    for branch in branches:
        branch_id = branch.get("id")
        branch_name = branch.get("name", "Bilinmiyor")
        folder_paths = branch.get("folder_paths", [])

        if not folder_paths:
            log.warning(f"⚠️  {branch_name}: Klasör tanımlı değil, atlandı.")
            continue

        for folder in folder_paths:
            folder = folder.strip()
            if not os.path.isdir(folder):
                log.warning(f"⚠️  Klasör bulunamadı: {folder} ({branch_name})")
                continue

            handler = PDFHandler(branch_id, branch_name)
            observer = Observer()
            observer.schedule(handler, folder, recursive=False)
            observer.start()
            observers.append(observer)
            watched += 1
            log.info(f"👁️  İzleniyor: {folder} → {branch_name}")

    if watched == 0:
        log.error("İzlenecek geçerli klasör bulunamadı. Şubelerinize klasör ekleyin.")
        return

    log.info(f"✅ {watched} klasör izleniyor. Çıkmak için Ctrl+C.")

    try:
        while True:
            time.sleep(60)
            # Her 60 saniyede şube listesini yenile (yeni şube/klasör eklendiyse)
            new_branches = fetch_branches()
            new_paths = set()
            for b in new_branches:
                for fp in b.get("folder_paths", []):
                    new_paths.add(fp.strip())
            current_paths = set()
            for b in branches:
                for fp in b.get("folder_paths", []):
                    current_paths.add(fp.strip())
            if new_paths != current_paths:
                log.info("🔄 Şube/klasör değişikliği algılandı, yeniden başlatılıyor...")
                for obs in observers:
                    obs.stop()
                for obs in observers:
                    obs.join()
                # Yeniden başlat
                branches = new_branches
                observers = []
                watched = 0
                for branch in branches:
                    branch_id = branch.get("id")
                    branch_name = branch.get("name", "Bilinmiyor")
                    for folder in branch.get("folder_paths", []):
                        folder = folder.strip()
                        if not os.path.isdir(folder):
                            continue
                        handler = PDFHandler(branch_id, branch_name)
                        observer = Observer()
                        observer.schedule(handler, folder, recursive=False)
                        observer.start()
                        observers.append(observer)
                        watched += 1
                        log.info(f"👁️  İzleniyor: {folder} → {branch_name}")
    except KeyboardInterrupt:
        log.info("Durduruluyor...")
        for obs in observers:
            obs.stop()
        for obs in observers:
            obs.join()
        log.info("Watcher durduruldu.")


if __name__ == "__main__":
    main()
