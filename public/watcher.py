#!/usr/bin/env python3
"""
PoliçeVeri - Klasör İzleme Scripti
====================================
Bu script belirlenen klasörleri izler ve yeni PDF dosyaları
geldiğinde otomatik olarak PoliçeVeri sistemine gönderir.

Gereksinimler:
    pip install watchdog requests

Kullanım:
    python watcher.py
"""

import os
import time
import base64
import json
import requests
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

# ============================================================
# YAPILANDIRMA - Kendi bilgilerinizle güncelleyin
# ============================================================
CONFIG = {
    "api_url": "BURAYA_FONKSIYON_URL_YAZIN",  # Dashboard > Code > Functions > pushPdf URL'si
    "agent_token": "BURAYA_AGENT_SECRET_TOKEN_YAZIN",  # Dashboard > Settings > Secrets

    # İzlenecek klasörler listesi
    # Her klasör için branch_id, company_id, policy_type_id belirtin
    "watched_folders": [
        {
            "path": r"C:\Policeler\Istanbul",
            "branch_id": "SUBE_ID",
            "company_id": "SIRKET_ID",
            "policy_type_id": "POLICE_TURU_ID",
            "label": "İstanbul Şubesi"
        },
        # Başka klasör eklemek için kopyalayın:
        # {
        #     "path": r"C:\Policeler\Ankara",
        #     "branch_id": "ANKARA_SUBE_ID",
        #     "company_id": "SIRKET_ID",
        #     "policy_type_id": "POLICE_TURU_ID",
        #     "label": "Ankara Şubesi"
        # },
    ]
}
# ============================================================

def send_pdf(file_path, folder_config):
    """PDF dosyasını API'ye gönderir."""
    file_name = os.path.basename(file_path)
    print(f"[→] Gönderiliyor: {file_name} ({folder_config['label']})")

    with open(file_path, "rb") as f:
        file_base64 = base64.b64encode(f.read()).decode("utf-8")

    payload = {
        "branch_id": folder_config["branch_id"],
        "company_id": folder_config["company_id"],
        "policy_type_id": folder_config["policy_type_id"],
        "file_name": file_name,
        "file_base64": file_base64,
    }

    headers = {
        "Content-Type": "application/json",
        "x-agent-token": CONFIG["agent_token"],
    }

    response = requests.post(CONFIG["api_url"], json=payload, headers=headers, timeout=120)
    result = response.json()

    if response.status_code == 200 and result.get("success"):
        print(f"[✓] Başarılı: {file_name} → Kayıt ID: {result.get('record_id')}")
    else:
        print(f"[✗] Hata: {file_name} → {result.get('error', 'Bilinmeyen hata')}")


class PDFHandler(FileSystemEventHandler):
    def __init__(self, folder_config):
        self.folder_config = folder_config
        self.processed = set()

    def on_created(self, event):
        if event.is_directory:
            return
        path = event.src_path
        if path.lower().endswith(".pdf") and path not in self.processed:
            # Dosyanın tamamen yazılmasını bekle
            time.sleep(1)
            if os.path.exists(path) and os.path.getsize(path) > 0:
                self.processed.add(path)
                send_pdf(path, self.folder_config)

    def on_moved(self, event):
        """Taşınan/yeniden adlandırılan dosyaları da yakala."""
        if event.is_directory:
            return
        path = event.dest_path
        if path.lower().endswith(".pdf") and path not in self.processed:
            time.sleep(1)
            if os.path.exists(path) and os.path.getsize(path) > 0:
                self.processed.add(path)
                send_pdf(path, self.folder_config)


def main():
    print("=" * 50)
    print("  PoliçeVeri - Klasör İzleme Scripti")
    print("=" * 50)

    if "BURAYA" in CONFIG["api_url"] or "BURAYA" in CONFIG["agent_token"]:
        print("\n[!] HATA: Lütfen CONFIG bölümündeki bilgileri doldurun!")
        print("    api_url ve agent_token ayarlanmamış.\n")
        return

    observers = []
    for folder in CONFIG["watched_folders"]:
        path = folder["path"]
        if not os.path.exists(path):
            print(f"[!] Klasör bulunamadı, atlanıyor: {path}")
            continue

        handler = PDFHandler(folder)
        observer = Observer()
        observer.schedule(handler, path, recursive=False)
        observer.start()
        observers.append(observer)
        print(f"[✓] İzleniyor: {path} → {folder['label']}")

    if not observers:
        print("[!] İzlenecek aktif klasör yok. CONFIG'i kontrol edin.")
        return

    print(f"\n[*] {len(observers)} klasör izleniyor. Durdurmak için Ctrl+C\n")

    try:
        while True:
            time.sleep(5)
    except KeyboardInterrupt:
        print("\n[*] Durduruluyor...")
        for obs in observers:
            obs.stop()
        for obs in observers:
            obs.join()
        print("[✓] Script durduruldu.")


if __name__ == "__main__":
    main()
