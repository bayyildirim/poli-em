#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve senkronizasyon scripti
Bilgisayarınızda arka planda çalışır ve belirlediğiniz klasörleri izler.
- Başlangıçta klasördeki dosyaları kontrol edip sistemde olmayan dosyaları yükler
- Sistemde olan ama klasörde olmayan PDF'leri siler
- Yeni eklenen PDF'leri otomatik yükler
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
CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "Kj8uYTVmRzEyM3E0dzVyczZkN2Y4ZzloMGowazFscG9tbmJ2Y3h6YXM",
}

PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdf"
SYNC_URL = "https://pdf-pulse-track.base44.app/api/functions/syncFolderWithDatabase"

# ============================================================================
# PDF EVENT HANDLER
# ============================================================================

class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, watched_folders):
        self.watched_folders = watched_folders
        self.processing = set()
    
    def on_created(self, event):
        if event.is_directory:
            return
        
        if not event.src_path.lower().endswith('.pdf'):
            return
        
        file_path = event.src_path
        if file_path in self.processing:
            return
        
        self.processing.add(file_path)
        time.sleep(2)  # Dosya yazılmasını bekle
        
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
# BAŞLANGIÇ KONTROLÜ
# ============================================================================

def initial_scan(watched_folders):
    """Başlangıçta klasörleri tarayıp tüm PDF'leri yükle"""
    print("\n[INIT] Klasörler taranıyor ve dosyalar kontrol ediliyor...\n")
    
    uploaded_count = 0
    skipped_count = 0
    failed_count = 0
    
    for folder_path in watched_folders:
        if not os.path.exists(folder_path):
            continue
        
        pdf_files = [f for f in os.listdir(folder_path) if f.lower().endswith('.pdf')]
        folder_name = os.path.basename(folder_path)
        print(f"[FOLDER] {folder_name} ({len(pdf_files)} dosya)")
        
        for pdf_file in pdf_files:
            file_path = os.path.join(folder_path, pdf_file)
            try:
                file_size = os.path.getsize(file_path)
                if file_size == 0:
                    print(f"[SKIP] {pdf_file} (boş dosya)")
                    skipped_count += 1
                    continue
                
                with open(file_path, 'rb') as f:
                    files = {'file': (pdf_file, f, 'application/pdf')}
                    response = requests.post(
                        PUSH_URL,
                        files=files,
                        headers={'X-Agent-Token': CONFIG['agent_token']},
                        timeout=60
                    )
                
                if response.status_code == 200:
                    uploaded_count += 1
                elif response.status_code == 409:  # Zaten sistemde
                    skipped_count += 1
                else:
                    print(f"[ERROR] {pdf_file} ({response.status_code})")
                    failed_count += 1
            
            except Exception as e:
                print(f"[ERROR] {pdf_file} ({str(e)[:50]})")
                failed_count += 1
    
    print(f"[INIT] Tamamlandı: {uploaded_count} yüklendi, {skipped_count} zaten sistemde, {failed_count} hata")

# ============================================================================
# SİNKRONİZASYON
# ============================================================================

def sync_with_database(watched_folders):
    """Klasörlerdeki dosyaları veritabanı ile senkronize et"""
    print("\n[SYNC] Senkronizasyon başlamak üzere...")
    
    try:
        # Tüm klasörlerdeki PDF dosyalarını topla
        all_files = []
        for folder_path in watched_folders:
            if os.path.exists(folder_path):
                pdf_files = [f for f in os.listdir(folder_path) if f.lower().endswith('.pdf')]
                all_files.extend(pdf_files)
        
        print(f"[SYNC] {len(all_files)} PDF dosyası bulundu klasörlerde")
        
        # API'ye gönder
        response = requests.post(
            SYNC_URL,
            json={'folder_files': all_files},
            headers={'X-Agent-Token': CONFIG['agent_token']},
            timeout=30
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"[OK] Senkronizasyon tamamlandı")
            print(f"     - {result.get('removed', 0)} dosya silindi (sistemde ama klasörde yok)")
            return True
        else:
            print(f"[ERROR] Senkronizasyon başarısız: {response.status_code}")
            return False
    
    except Exception as e:
        print(f"[ERROR] Senkronizasyon hatası: {e}")
        return False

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
    watched_folders = []
    
    # Her şube için klasörleri izlemeye başla
    for branch in config_data.get('branches', []):
        branch_name = branch.get('name', 'Bilinmeyen')
        for folder_path in branch.get('folder_paths', []):
            # Klasörün var olduğunu kontrol et
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path} ({branch_name})")
                continue
            
            # İzlemeye başla
            event_handler = PDFEventHandler(watched_folders)
            observer.schedule(event_handler, folder_path, recursive=False)
            watched_folders.append(folder_path)
            print(f"[WATCH] {folder_path}")
    
    if not watched_folders:
        print("\n[ERROR] İzlenecek klasör bulunamadı.")
        sys.exit(1)
    
    print(f"\n[OK] {len(watched_folders)} klasör izleniyor...")
    
    # Başlangıçta tüm dosyaları kontrol et ve yükle
    initial_scan(watched_folders)
    
    # Senkronizasyon yap (sistemde ama klasörde olmayan dosyaları sil)
    sync_with_database(watched_folders)
    
    print("\nYeni PDF dosyaları otomatik olarak yüklenecektir.")
    print("Her 1 saatte bir senkronizasyon yapılır.")
    print("Çıkmak için CTRL+C tuşuna basın.\n")
    
    observer.start()
    
    last_sync = time.time()
    sync_interval = 3600  # 1 saat
    
    try:
        while True:
            time.sleep(1)
            
            # Periyodik senkronizasyon (1 saatte bir)
            if time.time() - last_sync > sync_interval:
                sync_with_database(watched_folders)
                last_sync = time.time()
    
    except KeyboardInterrupt:
        print("\n[INFO] Kapatılıyor...")
        observer.stop()
    
    observer.join()
    print("[OK] Script durduruldu.")

if __name__ == '__main__':
    main()