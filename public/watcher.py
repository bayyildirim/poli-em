#!/usr/bin/env python3
"""
PoliçeVeri - Klasör İzleme Script
PDF dosyalarını izlenilen klasörlerden otomatik olarak sisteme yükler.
"""

import os
import time
import base64
import requests
import json
from pathlib import Path
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

# ==================== CONFIGURATION ====================
CONFIG = {
    "api_url": "https://api.base44.com/api/apps/YOUR_APP_ID/functions/pushPdf",
    "agent_token": "YOUR_AGENT_SECRET_TOKEN_HERE",
    
    "watched_folders": [
        {
            "path": r"C:\Policeler\Pelin",
            "branch_id": "69c2d57b9bec06e14de5cfc2",
            "label": "Pelin Şubesi"
        },
        # Başka şubeler için ekleyin:
        # {
        #     "path": r"C:\Policeler\Istanbul",
        #     "branch_id": "SUBE_ID_2",
        #     "label": "İstanbul Şubesi"
        # },
    ]
}
# ========================================================

class PDFHandler(FileSystemEventHandler):
    """PDF dosyalarını izler ve karşıya yükler."""
    
    def __init__(self, config):
        self.config = config
        self.uploaded_files = set()
    
    def on_created(self, event):
        """Yeni dosya eklendiğinde tetiklenir."""
        if event.is_directory:
            return
        
        file_path = event.src_path
        if not file_path.lower().endswith('.pdf'):
            return
        
        # Dosya tamamen yazıldığına emin olmak için biraz bekle
        time.sleep(1)
        
        # Dosya boyutunun değişmediğinden emin olmak için tekrar bekle
        try:
            initial_size = os.path.getsize(file_path)
            time.sleep(1)
            current_size = os.path.getsize(file_path)
            
            if initial_size != current_size:
                print(f"⏳ {Path(file_path).name} hala yazılıyor, biraz sonra tekrar deneneceği...")
                return
        except OSError:
            return
        
        # Dizini kontrol et - hangi şubenin klasörü
        branch_config = self._get_branch_config(file_path)
        if not branch_config:
            print(f"❌ {Path(file_path).name} - Eşleşen şube klasörü bulunamadı")
            return
        
        print(f"📄 Bulundu: {Path(file_path).name}")
        self._upload_pdf(file_path, branch_config)
    
    def _get_branch_config(self, file_path):
        """Dosyanın hangi şube klasöründe olduğunu belirle."""
        file_path = Path(file_path).resolve()
        
        for folder in self.config["watched_folders"]:
            folder_path = Path(folder["path"]).resolve()
            try:
                file_path.relative_to(folder_path)
                return folder
            except ValueError:
                continue
        
        return None
    
    def _upload_pdf(self, file_path, branch_config):
        """PDF'i API'ye yükle."""
        try:
            file_name = Path(file_path).name
            
            # Dosyayı base64 kodla
            with open(file_path, 'rb') as f:
                file_content = f.read()
            file_base64 = base64.b64encode(file_content).decode('utf-8')
            
            # API'ye gönder
            headers = {
                'x-agent-token': self.config["agent_token"],
                'Content-Type': 'application/json'
            }
            
            payload = {
                "branch_id": branch_config["branch_id"],
                "file_name": file_name,
                "file_base64": file_base64
            }
            
            print(f"⬆️  Yükleniyor: {file_name} ({branch_config['label']})")
            
            response = requests.post(
                self.config["api_url"],
                json=payload,
                headers=headers,
                timeout=30
            )
            
            if response.status_code == 200:
                result = response.json()
                print(f"✅ Başarıyla yüklendi! Kayıt ID: {result.get('record_id')}")
                print(f"   Veri çıkarma başlatıldı...")
                self.uploaded_files.add(file_path)
            else:
                print(f"❌ Yükleme hatalı: {response.status_code}")
                print(f"   Hata: {response.text}")
        
        except Exception as e:
            print(f"❌ Hata: {str(e)}")

def upload_existing_pdfs(config):
    """Klasörlerdeki mevcut PDF'leri yükle."""
    handler = PDFHandler(config)
    
    for folder in config["watched_folders"]:
        folder_path = Path(folder["path"])
        if not folder_path.exists():
            continue
        
        pdf_files = sorted(folder_path.glob("*.pdf"))
        if not pdf_files:
            continue
        
        print(f"\n📤 {folder['label']}'de {len(pdf_files)} PDF bulundu, yükleniyor...")
        for pdf_file in pdf_files:
            handler._upload_pdf(str(pdf_file), folder)
            time.sleep(0.5)  # API'yi fazla yüklememeк için ara

def main():
    """Ana program."""
    print("=" * 60)
    print("🔍 PoliçeVeri - Klasör İzleme Scripti")
    print("=" * 60)
    
    # Config kontrol et
    if CONFIG["agent_token"] == "YOUR_AGENT_SECRET_TOKEN_HERE":
        print("\n⚠️  HATA: AGENT_SECRET_TOKEN ayarlanmamış!")
        print("   1. Dashboard → Settings → Secrets")
        print("   2. AGENT_SECRET_TOKEN değerini kopyalayın")
        print("   3. Scriptte bu satırı düzenleyin:")
        print('      "agent_token": "KOPYALANAN_TOKEN"')
        return
    
    if CONFIG["api_url"] == "https://api.base44.com/api/apps/YOUR_APP_ID/functions/pushPdf":
        print("\n⚠️  HATA: API_URL ayarlanmamış!")
        print("   1. Dashboard → Code → Functions → pushPdf")
        print("   2. URL'i kopyalayın")
        print("   3. Scriptte bu satırı düzenleyin:")
        print('      "api_url": "KOPYALANAN_URL"')
        return
    
    # Klasörleri kontrol et
    print("\n📂 İzlenecek Klasörler:")
    for folder in CONFIG["watched_folders"]:
        path = Path(folder["path"])
        exists = "✅" if path.exists() else "❌"
        print(f"   {exists} {folder['label']}: {folder['path']}")
    
    # Mevcut PDF'leri yükle
    upload_existing_pdfs(CONFIG)
    
    print("\n🚀 İzleme başlatılıyor...")
    print("   Yeni PDF dosyaları otomatik olarak yüklenir.")
    print("   Çıkmak için CTRL+C basın.\n")
    
    # Observer başlat
    observer = Observer()
    handler = PDFHandler(CONFIG)
    
    for folder in CONFIG["watched_folders"]:
        folder_path = folder["path"]
        os.makedirs(folder_path, exist_ok=True)
        observer.schedule(handler, folder_path, recursive=False)
    
    observer.start()
    
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n\n⏹️  Script durduruldu.")
        observer.stop()
    
    observer.join()

if __name__ == "__main__":
    main()
