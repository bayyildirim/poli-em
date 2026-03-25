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
import base64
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
GET_SERVER_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getServerFiles"

# ============================================================================
# PDF EVENT HANDLER
# ============================================================================

class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, folder_to_branch_map, uploaded_state):
        self.folder_to_branch_map = folder_to_branch_map
        self.uploaded_state = uploaded_state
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
        time.sleep(2)
        
        try:
            file_key = f"{os.path.dirname(file_path)}/{os.path.basename(file_path)}"
            if file_key not in self.uploaded_state or not self.uploaded_state[file_key]:
                self.upload_pdf(file_path)
                self.uploaded_state[file_key] = True
                save_uploaded_files(self.uploaded_state)
        finally:
            self.processing.discard(file_path)
    
    def upload_pdf(self, file_path, attempt=1, max_attempts=3):
        """PDF dosyasını API'ye gönder (3 kere deneme)"""
        try:
            file_size = os.path.getsize(file_path)
            if file_size == 0:
                print(f"[SKIP] Boş dosya: {os.path.basename(file_path)}")
                return True
            
            file_name = os.path.basename(file_path)
            
            if attempt == 1:
                print(f"[UPLOAD] {file_name} ({file_size / 1024 / 1024:.1f} MB)")
            else:
                print(f"[RETRY {attempt}/{max_attempts}] {file_name}")
            
            branch_id = self._get_branch_id_for_file(file_path)
            if not branch_id:
                print(f"[ERROR] {file_name}: Şube ID bulunamadı")
                return False
            
            with open(file_path, 'rb') as f:
                file_base64 = base64.b64encode(f.read()).decode('utf-8')
            
            response = requests.post(
                PUSH_URL,
                json={
                    'branch_id': branch_id,
                    'file_name': file_name,
                    'file_base64': file_base64
                },
                headers={'X-Agent-Token': CONFIG['agent_token']},
                timeout=60
            )
            
            if response.status_code == 200:
                print(f"[OK] {file_name} başarıyla yüklendi")
                return True
            else:
                if attempt < max_attempts:
                    print(f"[WARN] {file_name} ({response.status_code}) - {attempt + 1}. denemede...")
                    time.sleep(2)
                    return self.upload_pdf(file_path, attempt + 1, max_attempts)
                else:
                    print(f"[ERROR] {file_name} {response.status_code}")
                    return False
        
        except FileNotFoundError:
            print(f"[ERROR] Dosya bulunamadı: {file_path}")
            return False
        except requests.exceptions.RequestException as e:
            if attempt < max_attempts:
                print(f"[WARN] {os.path.basename(file_path)} - Ağ hatası, {attempt + 1}. deneme...")
                time.sleep(2)
                return self.upload_pdf(file_path, attempt + 1, max_attempts)
            else:
                print(f"[ERROR] {os.path.basename(file_path)}: Ağ hatası")
                return False
        except Exception as e:
            print(f"[ERROR] {file_path}: {str(e)[:50]}")
            return False
    
    def _get_branch_id_for_file(self, file_path):
        """Dosya yolundan branch_id'yi bul"""
        for folder, branch_id in self.folder_to_branch_map.items():
            if file_path.startswith(folder):
                return branch_id
        return None

# ============================================================================
# DURUM YÖNETİMİ
# ============================================================================

def load_uploaded_files():
    """Daha önce upload edilen dosyaları yükle"""
    state_file = os.path.expanduser('~/.watcher_state.json')
    if os.path.exists(state_file):
        try:
            with open(state_file, 'r') as f:
                return json.load(f)
        except:
            return {}
    return {}

def save_uploaded_files(uploaded):
    """Upload edilen dosyaları kaydet"""
    state_file = os.path.expanduser('~/.watcher_state.json')
    try:
        with open(state_file, 'w') as f:
            json.dump(uploaded, f)
    except:
        pass

def get_server_files():
    """Sunucuda kayıtlı dosyaları al"""
    try:
        response = requests.post(
            GET_SERVER_FILES_URL,
            headers={'X-Agent-Token': CONFIG['agent_token']},
            timeout=10
        )
        if response.status_code == 200:
            data = response.json()
            return set(data.get('files', []))
    except:
        pass
    return set()

# ============================================================================
# BAŞLANGIÇ TARAMASI
# ============================================================================

def scan_and_sync(watched_folders, folder_to_branch_map):
    """Klasörleri tarayıp sadece yeni dosyaları senkronize et"""
    print("\n" + "=" * 60)
    print("BAŞLANGIÇ TARAMASI")
    print("=" * 60)
    
    total_files = 0
    successful = 0
    skipped = 0
    failed = []
    all_pdfs = []
    
    # Daha önceki yükleme durumunu al
    uploaded_state = load_uploaded_files()
    
    # Sunucudaki mevcut dosyaları al
    server_files = get_server_files()
    print(f"[INFO] Sunucuda {len(server_files)} dosya kayıtlı")
    
    # Sunucuda olmayan dosyaları state'ten kaldır (silinmiş olabilir)
    initial_state_count = len(uploaded_state)
    uploaded_state = {k: v for k, v in uploaded_state.items() if k.split('/')[-1] in server_files}
    removed_count = initial_state_count - len(uploaded_state)
    if removed_count > 0:
        print(f"[INFO] {removed_count} silinmiş dosya tekrar yüklenecek")
        save_uploaded_files(uploaded_state)
    
    handler = PDFEventHandler(folder_to_branch_map, uploaded_state)
    
    # Her klasörü tara
    for folder_path in watched_folders:
        try:
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path}")
                failed.append((folder_path, "Klasör bulunamadı"))
                continue
            
            # PDF dosyalarını bul
            pdf_files = sorted(list(Path(folder_path).glob('*.pdf')))
            file_count = len(pdf_files)
            total_files += file_count
            all_pdfs.extend(pdf_files)
            
            branch_id = folder_to_branch_map.get(folder_path, 'UNKNOWN')
            print(f"\n[SCAN] {folder_path}")
            print(f"       {file_count} PDF dosyası bulundu")
            
            # PDF dosyalarını yükle
            for pdf in pdf_files:
                file_key = f"{folder_path}/{pdf.name}"
                
                # Dosya daha yüklenmiş mi kontrol et
                if file_key in uploaded_state and uploaded_state[file_key]:
                    print(f"[SKIP] {pdf.name}")
                    skipped += 1
                    continue
                
                success = handler.upload_pdf(str(pdf))
                if success:
                    successful += 1
                    uploaded_state[file_key] = True
                else:
                    failed.append((pdf.name, "API hatası"))
        
        except Exception as e:
            print(f"[ERROR] {folder_path} taranırken hata: {e}")
            failed.append((folder_path, str(e)))
    
    # Durumu kaydet
    save_uploaded_files(uploaded_state)
    
    # Senkronizasyon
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
                print(f"     {result['removed']} eski kayıt silindi")
        else:
            print(f"[ERROR] Senkronizasyon başarısız: {response.status_code}")
    
    except Exception as e:
        print(f"[ERROR] Senkronizasyon hatası: {e}")
    
    # RAPOR
    print("\n" + "=" * 60)
    print("ÖZET RAPOR")
    print("=" * 60)
    print(f"Toplam dosya: {total_files}")
    print(f"Yeni yüklenenler: {successful}")
    print(f"Atlanmış (zaten var): {skipped}")
    if failed:
        print(f"Başarısız: {len(failed)}")
        print("\n❌ BAŞARISIZ DOSYALAR:")
        for filename, reason in failed:
            print(f"  • {filename} ({reason})")
    else:
        print(f"Başarısız: 0")
        if successful > 0 or skipped > 0:
            print("\n✓ Tarama tamamlandı!")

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
    print("PoliçeVeri PDF Watcher - Başlatılıyor")
    print("=" * 60)
    
    # Yapılandırmayı indir
    config_data = load_config()
    if not config_data:
        print("\n[ERROR] Yapılandırma yüklenemedi. Lütfen CONFIG değerlerini kontrol edin.")
        sys.exit(1)
    
    # Gözlemci oluştur
    observer = Observer()
    watched_folders = []
    folder_to_branch_map = {}
    
    # Her şube için klasörleri izlemeye başla
    for branch in config_data.get('branches', []):
        branch_id = branch.get('id')
        branch_name = branch.get('name', 'Bilinmeyen')
        
        for folder_path in branch.get('folder_paths', []):
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path} ({branch_name})")
                continue
            
            watched_folders.append(folder_path)
            folder_to_branch_map[folder_path] = branch_id
            print(f"[WATCH] {folder_path}")
    
    if not watched_folders:
        print("\n[ERROR] İzlenecek klasör bulunamadı.")
        sys.exit(1)
    
    # Durumu yükle
    uploaded_state = load_uploaded_files()
    
    # Handler'ı oluştur
    event_handler = PDFEventHandler(folder_to_branch_map, uploaded_state)
    for folder_path in watched_folders:
        observer.schedule(event_handler, folder_path, recursive=False)
    
    # Başlangıç taraması yap
    scan_and_sync(watched_folders, folder_to_branch_map)
    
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
