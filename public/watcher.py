#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve PDF yükleme scripti
Bilgisayarınızda arka planda çalışır ve belirlediğiniz klasörleri izler.
Yeni PDF dosyaları eklendiğinde otomatik olarak sisteme yükler.
"""

import os
import sys
import json
import requests
import time
from pathlib import Path
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

# ============================================================================
# KONFİGURASYON
# ============================================================================
# Aşağıdaki değerleri düzenleyin:
CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "Kj8uYTVmRzEyM3E0dzVyczZkN2Y4ZzloMGowazFscG9tbmJ2Y3h6YXM",  # AGENT_SECRET_TOKEN
}

PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdf"

# ============================================================================
# PDF EVENT HANDLER
# ============================================================================

class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, config_data):
        self.config_data = config_data
        self.processing = set()
    
    def on_created(self, event):
        if event.is_directory:
            return
        
        if not event.src_path.lower().endswith('.pdf'):
            return
        
        # Dosya tam yazılıncaya kadar bekle
        file_path = event.src_path
        if file_path in self.processing:
            return
        
        self.processing.add(file_path)
        time.sleep(1)
        
        try:
            self.upload_pdf(file_path)
        finally:
            self.processing.discard(file_path)
    
    def upload_pdf(self, file_path):
        """PDF dosyasını API'ye gönder"""
        try:
            file_size = os.path.getsize(file_path)
            if file_size == 0:
                print(f"[SKIP] Boş dosya: {file_path}")
                return
            
            file_name = os.path.basename(file_path)
            print(f"[UPLOAD] {file_name} ({file_size / 1024 / 1024:.1f} MB)")
            
            # Dosyayı oku ve gönder
            with open(file_path, 'rb') as f:
                files = {'file': (file_name, f, 'application/pdf')}
                response = requests.post(
                    PUSH_URL,
                    files=files,
                    headers={'X-Agent-Token': CONFIG['agent_token']},
                    timeout=60
                )
            
            if response.status_code == 200:
                print(f"[OK] {file_name} başarıyla yüklendi")
            else:
                print(f"[ERROR] {file_name} yüklenemedi: {response.status_code}")
                print(f"        {response.text[:200]}")
        
        except FileNotFoundError:
            print(f"[ERROR] Dosya bulunamadı: {file_path}")
        except requests.exceptions.RequestException as e:
            print(f"[ERROR] İstek başarısız: {e}")
        except Exception as e:
            print(f"[ERROR] {file_path} işlenirken hata: {e}")

# ============================================================================
# MAIN
# ============================================================================

def load_config():
    """Sunucudan şube yapılandırmasını indir"""
    try:
        print("[INFO] Sunucudan yapılandırma indiriliyor...")
        response = requests.get(
            CONFIG['config_url'],
            headers={'X-Agent-Token': CONFIG['agent_token']},
            timeout=10
        )
        
        if response.status_code != 200:
            print(f"[ERROR] Yapılandırma indirilemedi: {response.status_code}")
            return None
        
        config_data = response.json()
        print(f"[OK] {len(config_data.get('branches', []))} şube bulundu")
        return config_data
    
    except Exception as e:
        print(f"[ERROR] Yapılandırma indirme hatası: {e}")
        return None

def main():
    print("=" * 60)
    print("PoliçeVeri PDF Watcher - Klasör İzleme Başladı")
    print("=" * 60)
    
    # Yapılandırmayı indir
    config_data = load_config()
    if not config_data:
        print("\n[ERROR] Yapılandırma yüklenemedi. Lütfen CONFIG değerlerini kontrol edin.")
        sys.exit(1)
    
    # Gözlemci oluştur
    observer = Observer()
    event_handler = PDFEventHandler(config_data)
    
    # Her şube için klasörleri izlemeye başla
    watched_paths = []
    for branch in config_data.get('branches', []):
        branch_name = branch.get('name', 'Bilinmeyen')
        for folder_path in branch.get('folder_paths', []):
            # Klasörün var olduğunu kontrol et
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path} ({branch_name})")
                continue
            
            # İzlemeye başla
            observer.schedule(event_handler, folder_path, recursive=False)
            watched_paths.append((folder_path, branch_name))
            print(f"[WATCH] {folder_path}")
    
    if not watched_paths:
        print("\n[ERROR] İzlenecek klasör bulunamadı.")
        sys.exit(1)
    
    print(f"\n[OK] {len(watched_paths)} klasör izleniyor...")
    print("Yeni PDF dosyaları otomatik olarak yüklenecektir.")
    print("Çıkmak için CTRL+C tuşuna basın.\n")
    
    observer.start()
    
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n[INFO] Kapatılıyor...")
        observer.stop()
    
    observer.join()
    print("[OK] Script durduruldu.")

if __name__ == '__main__':
    main()
