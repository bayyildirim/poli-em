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
CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "Kj8uYTVmRzEyM3E0dzVyczZkN2Y4ZzloMGowazFscG9tbmJ2Y3h6YXM",
}
PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdf"
# ─────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S"
)
log = logging.getLogger(__name__)

processed = set()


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


def send_pdf(file_path, branch_id, branch_name):
    """PDF dosyasını API'ye gönder."""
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
            time.sleep(1)
            processed.add(path)
            log.info(f"📄 Yeni PDF: {Path(path).name} ({self.branch_name})")
            send_pdf(path, self.branch_id, self.branch_name)


def start_observers(branches):
    observers = []
    watched = 0
    for branch in branches:
        branch_id = branch.get("id")
        branch_name = branch.get("name", "Bilinmiyor")
        for folder in branch.get("folder_paths", []):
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
    return observers, watched


def get_all_paths(branches):
    return set(fp.strip() for b in branches for fp in b.get("folder_paths", []))


def main():
    log.info("🚀 PoliçeVeri Watcher başlıyor...")
    log.info("📡 Şube listesi API'den çekiliyor...")

    branches = fetch_branches()
    if not branches:
        log.error("Hiç şube bulunamadı. Bağlantıyı kontrol edin.")
        return

    observers, watched = start_observers(branches)

    if watched == 0:
        log.error("İzlenecek geçerli klasör bulunamadı. Şubelerinize klasör ekleyin.")
        return

    log.info(f"✅ {watched} klasör izleniyor. Çıkmak için Ctrl+C.")

    try:
        while True:
            time.sleep(60)
            # Her 60 saniyede yeni şube/klasör kontrolü yap
            new_branches = fetch_branches()
            if get_all_paths(new_branches) != get_all_paths(branches):
                log.info("🔄 Değişiklik algılandı, yeniden başlatılıyor...")
                for obs in observers:
                    obs.stop()
                for obs in observers:
                    obs.join()
                branches = new_branches
                observers, watched = start_observers(branches)
                log.info(f"✅ {watched} klasör izleniyor.")
    except KeyboardInterrupt:
        log.info("Durduruluyor...")
        for obs in observers:
            obs.stop()
        for obs in observers:
            obs.join()
        log.info("Watcher durduruldu.")


if __name__ == "__main__":
    main()
