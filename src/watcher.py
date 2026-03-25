#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve senkronizasyon scripti
Bilgisayarınızda arka planda çalışır ve belirlediğiniz klasörleri izler.
"""

import os
import sys
import json
import requests
import time
from collections import Counter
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
SERVER_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getServerFiles"
WATCHER_VERSION = "watcher-v2026.03.25-1"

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
# BAŞLANGIÇ TARAMASI
# ============================================================================

def scan_and_sync(watched_folders):
    """Klasörleri tarayıp sistemle senkronize et"""
    print("\n" + "=" * 60)
    print("BAŞLANGIÇ TARAMASI")
    print("=" * 60)
    
    total_files = 0
    folder_stats = {}
    errors = []
    all_pdfs = []
    
    # Her klasörü tara
    for folder_path in watched_folders:
        try:
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path}")
                errors.append(f"Klasör bulunamadı: {folder_path}")
                folder_stats[folder_path] = {"count": 0, "error": "Klasör bulunamadı"}
                continue
            
            # PDF dosyalarını bul
            pdf_files = list(Path(folder_path).glob('*.pdf'))
            file_count = len(pdf_files)
            total_files += file_count
            all_pdfs.extend(pdf_files)
            
            folder_stats[folder_path] = {"count": file_count, "error": None}
            print(f"[SCAN] {folder_path}")
            print(f"       → {file_count} PDF dosyası bulundu - yükleniyor...")
            
            # PDF dosyalarını yükle
            for pdf in pdf_files:
                try:
                    with open(str(pdf), 'rb') as f:
                        files = {'file': (pdf.name, f, 'application/pdf')}
                        response = requests.post(
                            PUSH_URL,
                            files=files,
                            headers={'X-Agent-Token': CONFIG['agent_token']},
                            timeout=60
                        )
                    if response.status_code == 200:
                        print(f"       ✓ {pdf.name}")
                    else:
                        print(f"       ✗ {pdf.name} ({response.status_code})")
                except Exception as e:
                    print(f"       ✗ {pdf.name} ({str(e)[:30]})")
        
        except Exception as e:
            print(f"[ERROR] {folder_path} taranırken hata: {e}")
            errors.append(f"{folder_path}: {str(e)}")
            folder_stats[folder_path] = {"count": 0, "error": str(e)}
    
    # Senkronizasyon - database'i klasör durumuna göre güncelle
    print(f"\n[INFO] Sunucuyla senkronize ediliyor...")
    folder_file_names = [pdf.name for pdf in all_pdfs]
    try:
        response = requests.post(
            SYNC_URL,
            json={"folder_files": folder_file_names},
            headers={'X-Agent-Token': CONFIG['agent_token']},
            timeout=30
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"[OK] Senkronizasyon tamamlandı")
            if result.get('removed'):
                print(f"     → {result['removed']} eski kayıt silindi")
        else:
            print(f"[ERROR] Senkronizasyon başarısız: {response.status_code}")
    
    except Exception as e:
        print(f"[ERROR] Senkronizasyon hatası: {e}")

    print(f"\n[INFO] Sistem kayıtları kontrol ediliyor...")
    server_files = get_server_files()

    local_counter = Counter()
    local_display_names = {}
    for pdf in all_pdfs:
        normalized_name = pdf.name.strip().lower()
        local_counter[normalized_name] += 1
        local_display_names.setdefault(normalized_name, pdf.name)

    server_counter = Counter()
    for file_name in server_files:
        normalized_name = str(file_name).strip().lower()
        if normalized_name:
            server_counter[normalized_name] += 1

    missing_entries = []
    for normalized_name, local_count in local_counter.items():
        server_count = server_counter.get(normalized_name, 0)
        if local_count > server_count:
            missing_entries.append((local_display_names[normalized_name], local_count - server_count))

    if missing_entries:
        total_missing = sum(diff for _, diff in missing_entries)
        print(f"[WARN] Sistemde eksik görünen dosyalar: {total_missing}")
        for file_name, diff in sorted(missing_entries, key=lambda item: item[0].lower()):
            suffix = f" (eksik adet: {diff})" if diff > 1 else ""
            print(f"       - {file_name}{suffix}")
    else:
        print("[OK] Klasördeki tüm dosyalar sistemde görünüyor")
    
    # Özet
    print("\n" + "=" * 60)
    print("ÖZET")
    print("=" * 60)
    print(f"Toplam dosya: {total_files}")
    print(f"İzlenen klasörler: {len(watched_folders)}")
    
    if errors:
        print(f"\nHATALAR ({len(errors)}):")
        for error in errors:
            print(f"  • {error}")
    else:
        print("\n✓ Tüm klasörler başarıyla tarandı")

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

def get_server_files():
    """Sunucudaki kayıtlı dosya isimlerini al"""
    try:
        response = requests.get(
            SERVER_FILES_URL,
            headers={'X-Agent-Token': CONFIG['agent_token']},
            timeout=20
        )

        if response.status_code != 200:
            print(f"[ERROR] Sunucu dosya listesi alınamadı: {response.status_code}")
            return []

        data = response.json()
        return data.get('files', []) or []

    except Exception as e:
        print(f"[ERROR] Sunucu dosya listesi hatası: {e}")
        return []

def main():
    print("=" * 60)
    print("PoliçeVeri PDF Watcher - Başlatılıyor")
    print(f"Sürüm: {WATCHER_VERSION}")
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
    
    # Başlangıç taraması yap
    scan_and_sync(watched_folders)
    
    print(f"\n[OK] {len(watched_folders)} klasör izleniyor...")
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