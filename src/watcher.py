#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve senkronizasyon scripti
Sürüm: watcher-v2026.03.30-4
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

# ============================================================================
# KONFİGURASYON
# ============================================================================
CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    # Token koda YAZILMAZ. Bilgisayarınızda AGENT_TOKEN ortam değişkeni olarak
    # tanımlayın (Windows: setx AGENT_TOKEN "..."), ya da bu dosyanın yanına
    # agent_token.txt koyup içine sadece token'ı yazın.
    "agent_token": os.environ.get("AGENT_TOKEN", "").strip()
    or (Path(__file__).with_name("agent_token.txt").read_text(encoding="utf-8").strip()
        if Path(__file__).with_name("agent_token.txt").exists() else ""),
}

PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdf"
SYNC_URL = "https://pdf-pulse-track.base44.app/api/functions/syncFolderWithDatabase"
SERVER_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getServerFiles"
HEARTBEAT_URL = "https://pdf-pulse-track.base44.app/api/functions/watcherHeartbeat"
GET_EXISTING_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getExistingFileNames"
WATCHER_VERSION = "watcher-v2026.08.27-1"
FILE_RENAME_WAIT_SECONDS = 120  # Yeni dosya algılandığında isim değişikliği ihtimaline karşı bekleme süresi
HEARTBEAT_INTERVAL = 60  # saniye
CACHE_FILE = Path(__file__).with_name("watcher_scan_cache.json")
print(f"[INIT] Cache file path: {CACHE_FILE}")
print(f"[INIT] Cache file exists: {CACHE_FILE.exists()}")
if CACHE_FILE.exists():
    print(f"[INIT] Cache file size: {CACHE_FILE.stat().st_size} bytes")
REQUEST_GAP_SECONDS = 2.5
_request_lock = threading.Lock()
_last_request_at = 0.0


# ============================================================================
# OCR (EasyOCR) - Taranmış PDF'lerden metin çıkarma (kredi tasarrufu)
# ============================================================================

_ocr_reader = None
_ocr_initialized = False

def get_ocr_reader():
    """EasyOCR reader'ı lazy olarak başlat (ilk çağrıda model indirir)"""
    global _ocr_reader, _ocr_initialized
    if _ocr_initialized:
        return _ocr_reader
    _ocr_initialized = True
    try:
        import easyocr
        _ocr_reader = easyocr.Reader(['tr', 'en'], gpu=False)
        print("[OCR] EasyOCR başlatıldı (tr+en, CPU modu)")
        return _ocr_reader
    except ImportError:
        print("[WARN] EasyOCR kurulu değil. Taranmış PDF'ler için vision LLM kullanılacak.")
        print("       Kurmak için: pip install easyocr PyMuPDF Pillow")
        return None
    except Exception as e:
        print(f"[WARN] EasyOCR başlatılamadı: {e}")
        return None


def extract_pdf_text_with_ocr(file_path):
    """
    PDF'den metin çıkar. Önce dijital metni dener (PyMuPDF),
    başarısız olursa (taranmış PDF) EasyOCR ile OCR yapar.
    Başarılı olursa metni, olmazsa None döner.
    Kredi harcamaz — tamamen yerel CPU'da çalışır.
    """
    file_name = os.path.basename(file_path)

    # Adım 1: Dijital metin çıkarma (PyMuPDF ile — hızlı)
    text = None
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(file_path)
        pages_text = []
        for page_num in range(min(len(doc), 5)):
            page = doc[page_num]
            page_text = page.get_text("text") or ''
            if page_text.strip():
                pages_text.append(page_text.strip())
        doc.close()
        text = '\n\n'.join(pages_text).strip() if pages_text else None
    except ImportError:
        pass
    except Exception:
        pass

    # Dijital metin yeterli ise OCR yapma
    if text and len(text) >= 800:
        return text

    # Adım 2: Dijital metin yetersiz — EasyOCR ile taranmış PDF'i oku
    print(f"[OCR] {file_name} → dijital metin yetersiz ({len(text or '')} karakter), OCR deneniyor...")
    reader = get_ocr_reader()
    if not reader:
        return None

    try:
        import fitz
        import io
        import numpy as np
        from PIL import Image

        doc = fitz.open(file_path)
        all_text = []
        for page_num in range(min(len(doc), 5)):
            page = doc[page_num]
            # Sayfayı görüntüye dönüştür (300 DPI — OCR için yeterli çözünürlük)
            pix = page.get_pixmap(dpi=300)
            img_bytes = pix.tobytes("png")
            img = Image.open(io.BytesIO(img_bytes))
            # EasyOCR numpy array bekler
            results = reader.readtext(np.array(img))
            page_text = ' '.join([result[1] for result in results])
            if page_text.strip():
                all_text.append(page_text.strip())

        doc.close()
        ocr_text = '\n\n'.join(all_text).strip()

        if ocr_text and len(ocr_text) >= 100:
            print(f"[OCR] {file_name} → OCR başarılı ({len(ocr_text)} karakter)")
            return ocr_text
        else:
            print(f"[OCR] {file_name} → OCR yetersiz ({len(ocr_text)} karakter)")
            return None
    except ImportError:
        print("[WARN] PyMuPDF/Pillow/numpy kurulu değil. OCR yapılamıyor.")
        print("       Kurmak için: pip install PyMuPDF Pillow numpy")
        return None
    except Exception as e:
        print(f"[OCR] {file_name} → OCR hatası: {e}")
        return None


def normalize_path(path):
    return str(Path(path).resolve()).lower()

def normalize_filename(name):
    """Dosya adını normalize et (whitespace sil, lowercase)"""
    return str(name).strip().lower()

def to_title_case(name):
    """Dosya adını UPPERCASE'e dönüştür"""
    return str(name).strip().upper()


def get_branch_id_for_file(file_path, folder_branch_map):
    folder_path = normalize_path(Path(file_path).parent)
    return folder_branch_map.get(folder_path)


def throttle_upload_request():
    global _last_request_at

    with _request_lock:
        now = time.monotonic()
        wait_seconds = REQUEST_GAP_SECONDS - (now - _last_request_at)
        if wait_seconds > 0:
            time.sleep(wait_seconds)
        _last_request_at = time.monotonic()


def wait_for_file_ready(file_path, max_wait=10):
    """Wait until file is fully written (size stable for 2 seconds)"""
    last_size = 0
    stable_count = 0
    start = time.time()
    
    while time.time() - start < max_wait:
        try:
            current_size = os.path.getsize(file_path)
            if current_size == last_size and current_size > 0:
                stable_count += 1
                if stable_count >= 4:  # 2 seconds (4 * 0.5s)
                    return True
            else:
                stable_count = 0
            last_size = current_size
            time.sleep(0.5)
        except:
            return False
    return False

# ============================================================================
# PDF EVENT HANDLER
# ============================================================================

class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, folder_branch_map, base_folder, branch_id, branch_name=''):
        self.folder_branch_map = folder_branch_map
        self.base_folder = normalize_path(base_folder)
        self.branch_id = branch_id
        self.branch_name = branch_name
        self.processing = set()
        self.cancelled_paths = set()  # on_moved tarafından iptal edilen on_created beklemeleri
    
    def on_created(self, event):
        if event.is_directory:
            return
        
        if not event.src_path.lower().endswith('.pdf'):
            return
        
        file_path = event.src_path
        if file_path in self.processing:
            return
        
        self.processing.add(file_path)
        
        # Wait for file to be fully written
        if not wait_for_file_ready(file_path):
            print(f"[WARN] Dosya yazılması timeout: {os.path.basename(file_path)}")
            self.processing.discard(file_path)
            return
        
        # Dosya ismi değişme ihtimaline karşı bekle
        original_name = os.path.basename(file_path)
        try:
            size_before = os.path.getsize(file_path)
        except:
            size_before = -1
        
        print(f"[WAIT] {original_name} → {FILE_RENAME_WAIT_SECONDS}sn bekleniyor (isim değişikliği kontrolü)...")
        
        # 120sn'yi küçük aralıklarla bekle — on_moved iptal edebilsin
        wait_start = time.time()
        while time.time() - wait_start < FILE_RENAME_WAIT_SECONDS:
            if file_path in self.cancelled_paths:
                self.cancelled_paths.discard(file_path)
                print(f"[CANCEL] {original_name} → on_moved tarafından iptal edildi (rename algılandı)")
                self.processing.discard(file_path)
                return
            time.sleep(1)
        
        # Bekleme sonrası dosya hâlâ aynı isimle mevcut mu kontrol et
        if not os.path.exists(file_path):
            print(f"[SKIP] {original_name} bekleme sırasında taşındı/silindi/yeniden adlandırıldı, atlanıyor")
            self.processing.discard(file_path)
            return
        
        # Dosya boyutu değişmiş mi kontrol et
        try:
            size_after = os.path.getsize(file_path)
        except:
            print(f"[SKIP] {original_name} dosya boyutu okunamıyor, atlanıyor")
            self.processing.discard(file_path)
            return
        
        if size_after == 0:
            print(f"[SKIP] {original_name} boş dosya (0 byte), atlanıyor")
            self.processing.discard(file_path)
            return
        
        if size_before != size_after:
            print(f"[INFO] {original_name} boyutu değişti ({size_before} → {size_after}), dosya yazılması bekleniyor...")
            if not wait_for_file_ready(file_path, max_wait=15):
                print(f"[WARN] {original_name} dosya hala yazılıyor, atlanıyor")
                self.processing.discard(file_path)
                return
        
        try:
            # Dosya adını Title Case'e dönüştür
            file_name = os.path.basename(file_path)
            title_case_name = to_title_case(file_name.replace('.pdf', '')) + '.pdf'
            if title_case_name != file_name:
                new_path = os.path.join(os.path.dirname(file_path), title_case_name)
                try:
                    os.rename(file_path, new_path)
                    file_path = new_path
                except:
                    pass
            self.upload_pdf(file_path)
        finally:
            self.processing.discard(file_path)
    
    def on_moved(self, event):
        if event.is_directory:
            return
        
        if not event.dest_path.lower().endswith('.pdf'):
            return
        
        dest_path = event.dest_path
        src_path = event.src_path
        
        # Eğer eski yol on_created'da bekliyorsa, o beklemeyi iptal et
        if src_path in self.processing:
            self.cancelled_paths.add(src_path)
            print(f"[INFO] {os.path.basename(src_path)} → on_created bekleme iptal ediliyor (rename algılandı)")
        
        if dest_path in self.processing:
            return
        
        self.processing.add(dest_path)
        
        try:
            # Dosyanın yazılmasını bekle
            if not wait_for_file_ready(dest_path, max_wait=10):
                print(f"[WARN] Rename sonrası dosya hazır olmadı: {os.path.basename(dest_path)}")
                # Dosya hâlâ mevcut mu kontrol et
                if not os.path.exists(dest_path):
                    print(f"[WARN] Dosya artık mevcut değil, atlanıyor: {dest_path}")
                    return
            
            old_name = os.path.basename(event.src_path)
            new_name = os.path.basename(dest_path)
            
            # Boş veya geçersiz dosya adı kontrolü
            name_without_ext = new_name.replace('.pdf', '').replace('.PDF', '').strip()
            if not name_without_ext:
                print(f"[WARN] Geçersiz dosya adı algılandı, atlanıyor: '{new_name}'")
                return
            
            # Eğer adı Title Case değilse, düzelt
            title_case_name = to_title_case(name_without_ext) + '.pdf'
            if title_case_name != new_name:
                corrected_path = os.path.join(os.path.dirname(dest_path), title_case_name)
                try:
                    os.rename(dest_path, corrected_path)
                    dest_path = corrected_path
                    new_name = title_case_name
                except Exception as e:
                    print(f"[WARN] Rename düzeltme başarısız: {e}")
            
            print(f"[RENAME/MOVE] {old_name} → {new_name}")
            
            # Eski adı da normalize et (büyük-küçük harf uyumu için)
            old_name_upper = to_title_case(old_name.replace('.pdf', '').replace('.PDF', '')) + '.pdf'
            
            # Dosya adı güncelleme dene (hem orijinal hem normalize edilmiş eski adla)
            if self.update_file_record(old_name, new_name):
                return
            if old_name_upper != old_name and self.update_file_record(old_name_upper, new_name):
                return
            
            # Güncellemeler başarısız olursa, eski kaydı sil ve yeni yükle
            print(f"[FALLBACK] Update başarısız, eski kayıt siliniyor ve yeni yükleniyor...")
            deleted = self.delete_file_record(old_name) or self.delete_file_record(old_name_upper)
            if deleted:
                self.upload_pdf(dest_path)
            else:
                # Eski kayıt yoksa, sadece yeni yükle
                print(f"[INFO] Eski kayıt bulunamadı, doğrudan yükleniyor...")
                self.upload_pdf(dest_path)
        finally:
            self.processing.discard(dest_path)
    
    def on_deleted(self, event):
        if event.is_directory:
            return
        
        if not event.src_path.lower().endswith('.pdf'):
            return
        
        file_name = os.path.basename(event.src_path)
        print(f"[DELETE] {file_name} silindi")
        self.delete_file_record(file_name)
    
    def update_file_record(self, old_file_name, new_file_name):
        try:
            for attempt in range(4):
                response = requests.post(
                    "https://pdf-pulse-track.base44.app/api/functions/updateFileRecord",
                    json={"old_file_name": old_file_name, "new_file_name": new_file_name, "branch_id": self.branch_id},
                    headers={"X-Watcher-Token": CONFIG['agent_token']},
                    timeout=30
                )
                if response.status_code == 200:
                    print(f"[UPDATE] Veritabanında güncellendi: {old_file_name} → {new_file_name}")
                    return True
                
                if response.status_code == 429 or "rate limit" in response.text.lower():
                    if attempt < 3:
                        delay = 1200 * (attempt + 1)
                        print(f"[RETRY] Güncelleme rate limit, {delay}ms sonra yeniden dene...")
                        time.sleep(delay / 1000)
                        continue
                
                print(f"[ERROR] Güncelleme başarısız: {response.status_code}")
                return False
        except Exception as e:
            print(f"[ERROR] updateFileRecord: {str(e)}")
            return False
    
    def delete_file_record(self, file_name):
        try:
            for attempt in range(4):
                response = requests.post(
                    "https://pdf-pulse-track.base44.app/api/functions/deleteFileRecord",
                    json={"file_name": file_name, "branch_id": self.branch_id},
                    headers={"X-Watcher-Token": CONFIG['agent_token']},
                    timeout=30
                )
                if response.status_code == 200:
                    data = response.json()
                    if data.get("deleted") is False:
                        print(f"[KEEP] {data.get('message', 'Referans olduğu için korundu.')}")
                    else:
                        print(f"[DELETE] Veritabanından silindi: {file_name}")
                    return True
                
                if response.status_code == 429 or "rate limit" in response.text.lower():
                    if attempt < 3:
                        delay = 1200 * (attempt + 1)
                        print(f"[RETRY] Silme rate limit, {delay}ms sonra yeniden dene...")
                        time.sleep(delay / 1000)
                        continue
                
                print(f"[ERROR] Silme başarısız: {response.status_code}")
                return False
        except Exception as e:
            print(f"[ERROR] deleteFileRecord: {str(e)}")
            return False
    
    def upload_pdf(self, file_path):
        return upload_pdf_file(file_path, self.branch_id, branch_name=self.branch_name)

# ============================================================================
# BAŞLANGIÇ TARAMASI
# ============================================================================

def upload_pdf_file(file_path, branch_id, existing_file_names_set=None, branch_name=''):
    try:
        file_size = os.path.getsize(file_path)
        if file_size == 0:
            print(f"[SKIP] Boş dosya: {file_path}")
            return False

        file_name = os.path.basename(file_path)
        # Dosya adını Title Case'e dönüştür (veritabanına kaydedilecek)
        file_name = to_title_case(file_name.replace('.pdf', '')) + '.pdf'
        
        # Eğer toplu kontrol listesi verilmişse onu kullan, yoksa tekrar sorgula
        if existing_file_names_set is not None:
            normalized_name = normalize_filename(file_name)
            if normalized_name in existing_file_names_set:
                print(f"[SKIP] {file_name} sistemde zaten mevcut, atlandı")
                return True
        else:
            # Fallback: tekil kontrol — şube bazlı
            existing = get_existing_file_names([file_name], branch_id=branch_id)
            normalized_name = normalize_filename(file_name)
            if normalized_name in existing:
                print(f"[SKIP] {file_name} sistemde zaten mevcut, atlandı")
                return True

        branch_label = f" [{branch_name}]" if branch_name else ""
        print(f"[UPLOAD] {file_name}{branch_label} ({file_size / 1024 / 1024:.1f} MB)")

        # OCR: Taranmış PDF'lerden metni yerel olarak çıkar (kredi tasarrufu)
        # Dijital PDF'lerde PyMuPDF metni hızlıca çıkarır, taranmışlarda EasyOCR devreye girer.
        # Backend bu metni LLM'e gönderir, vision LLM'e (kredi harcatan) düşmez.
        ocr_text = None
        try:
            ocr_text = extract_pdf_text_with_ocr(file_path)
        except Exception as e:
            print(f"[OCR] {file_name} OCR hatası (atlanıyor): {e}")

        for attempt in range(4):
            try:
                with open(file_path, 'rb') as f:
                    files = {'file': (file_name, f, 'application/pdf')}
                    data = {'branch_id': branch_id}
                    if ocr_text:
                        data['ocr_text'] = ocr_text
                    throttle_upload_request()
                    response = requests.post(
                        PUSH_URL,
                        data=data,
                        files=files,
                        headers={'X-Watcher-Token': CONFIG['agent_token']},
                        timeout=60
                    )

                if response.status_code == 200:
                    try:
                        result = response.json()
                        if result.get("skipped"):
                            print(f"[SKIP] {file_name}{branch_label} sistemde zaten mevcut, atlandı")
                        else:
                            print(f"[OK] {file_name}{branch_label} başarıyla yüklendi")
                    except:
                        print(f"[OK] {file_name}{branch_label} başarıyla yüklendi")
                    return True

                if response.status_code == 429 or "rate limit" in response.text.lower():
                    if attempt < 3:
                        delay = 1200 * (attempt + 1)
                        print(f"[RETRY] {file_name} rate limit, {delay}ms sonra yeniden dene...")
                        time.sleep(delay / 1000)
                        continue

                print(f"[ERROR] {file_name} yüklenemedi: {response.status_code}")
                print(f"        {response.text[:200]}")
                return False
                
            except requests.exceptions.RequestException as e:
                if attempt < 3 and ("timeout" in str(e).lower() or "connection" in str(e).lower()):
                    delay = 1000 * (attempt + 1)
                    print(f"[RETRY] {file_name} bağlantı hatası, {delay}ms sonra yeniden dene...")
                    time.sleep(delay / 1000)
                    continue
                raise

        return False

    except FileNotFoundError:
        print(f"[ERROR] Dosya bulunamadı: {file_path}")
        return False
    except requests.exceptions.RequestException as e:
        print(f"[ERROR] İstek başarısız: {e}")
        return False
    except Exception as e:
        print(f"[ERROR] {file_path} işlenirken hata: {e}")
        return False


def get_file_signature(file_path):
    stats = os.stat(file_path)
    return {
        "size": stats.st_size,
        "mtime": int(stats.st_mtime),
    }


def load_scan_cache():
    if not CACHE_FILE.exists():
        print(f"[DEBUG] Cache file yok, boş başla")
        return {}

    try:
        with open(CACHE_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        # Cache yapısı: {"_metadata": {...}, "file_paths": {...}}
        if isinstance(data, dict) and "_metadata" in data:
            loaded_count = len(data.get("file_paths", {}))
            print(f"[OK] Cache yüklendi: {loaded_count} dosya")
            return data
        
        # Eski format uyumluluğu
        if isinstance(data, dict):
            print(f"[OK] Cache yüklendi: {len(data)} dosya")
            return {"file_paths": data, "_metadata": {}}
        
        return {}
    except Exception as e:
        print(f"[ERROR] Cache okunamadı: {e}")
        import traceback
        print(traceback.format_exc())
        return {}


def save_scan_cache(cache):
    try:
        # Atomik yazma (geçici file + rename)
        temp_file = Path(str(CACHE_FILE) + '.tmp')
        
        # Cache yapısına metadata ekle
        if isinstance(cache, dict) and "_metadata" not in cache:
            cache = {"file_paths": cache, "_metadata": {}}
        
        with open(temp_file, 'w', encoding='utf-8') as f:
            json.dump(cache, f, ensure_ascii=False, indent=2)
        temp_file.replace(CACHE_FILE)
        
        file_count = len(cache.get("file_paths", {})) if isinstance(cache, dict) else 0
        print(f"[OK] Cache kaydedildi: {file_count} dosya")
    except Exception as e:
        print(f"[ERROR] Cache kaydedilemedi: {e}")
        import traceback
        print(traceback.format_exc())


def get_existing_file_names(file_names, branch_id=None):
     """Sunucudan toplu olarak mevcut dosyaları kontrol et (şube bazlı)"""
     if not file_names:
         return set()

     for attempt in range(4):
         try:
             normalized_file_names = [normalize_filename(f) for f in file_names]
             print(f"[DEBUG-GEF-REQ] {len(file_names)} dosya için kontrol başlanıyor, branch={branch_id}, attempt={attempt+1}")
             payload = {"file_names": normalized_file_names}
             if branch_id:
                 payload["branch_id"] = branch_id
             response = requests.post(
                 GET_EXISTING_FILES_URL,
                 json=payload,
                 headers={'X-Watcher-Token': CONFIG['agent_token']},
                 timeout=30
             )

             print(f"[DEBUG-GEF-RESP] Status: {response.status_code}")
             if response.status_code == 200:
                 data = response.json()
                 existing = set(data.get('existing_file_names', []))
                 print(f"[DEBUG-GEF] {len(existing)} mevcut dosya bulundu")
                 return existing
             
             is_rate_limit = response.status_code == 429 or "rate limit" in response.text.lower()
             is_temp_error = response.status_code in [500, 502, 503, 504]
             
             if (is_rate_limit or is_temp_error) and attempt < 3:
                 delay = 2000 * (attempt + 1)
                 reason = "Rate limit" if is_rate_limit else f"Server error ({response.status_code})"
                 print(f"[RETRY-GEF] {reason}, {delay}ms sonra yeniden dene...")
                 time.sleep(delay / 1000)
                 continue
             
             print(f"[WARN] Dosya listesi kontrol başarısız: {response.status_code}")
             print(f"[DEBUG-GEF-ERR] Response: {response.text[:100]}")
             return set()
             
         except Exception as e:
             if attempt < 3:
                 delay = 1000 * (attempt + 1)
                 print(f"[RETRY-GEF] Hata ({str(e)[:30]}), {delay}ms sonra yeniden dene...")
                 time.sleep(delay / 1000)
                 continue
             print(f"[WARN] Dosya listesi kontrol hatası: {e}")
             return set()
     
     return set()


def scan_and_sync(watched_folders, folder_branch_map, branch_name_map=None):
     if branch_name_map is None:
         branch_name_map = {}
     print("\n" + "=" * 60)
     print("BAŞLANGIÇ TARAMASI")
     print("=" * 60)

     total_files = 0
     folder_stats = {}
     errors = []
     all_pdfs = []
     pending_uploads = []
     scan_cache = load_scan_cache()
     
     # Cache yapısını normalize et
     if isinstance(scan_cache, dict) and "_metadata" in scan_cache:
         file_paths_cache = scan_cache.get("file_paths", {})
     else:
         file_paths_cache = scan_cache if isinstance(scan_cache, dict) else {}
     
     updated_scan_cache = dict(file_paths_cache)
     skipped_files = 0
     uploaded_files = 0
     
     # Cache'i sunucu ile senkronize et
     print("[INFO] Sunucu dosya listesi alınıyor...")
     server_files = get_server_files()
     server_normalized_names = set(normalize_filename(f) for f in server_files)
     
     print(f"[INFO] Sunucuda {len(server_normalized_names)} dosya var")
     
     # Cache'deki dosyaları sunucu listesi ile kontrol et
     # Sunucuda olmayan dosyaları cache'ten sil
     cache_before = len(updated_scan_cache)
     for cached_path in list(updated_scan_cache.keys()):
         try:
             cached_file_name = normalize_filename(Path(cached_path).name)
             if cached_file_name not in server_normalized_names:
                 del updated_scan_cache[cached_path]
                 print(f"[CLEANUP] Cache'den silindi: {Path(cached_path).name} (sunucuda yok)")
         except:
             pass
     
     cache_after = len(updated_scan_cache)
     if cache_before > cache_after:
         print(f"[INFO] Cache temizlendi: {cache_before - cache_after} dosya silindi")

     # Toplu dosya kontrolü için önce tüm PDF'leri bul
     for folder_path in watched_folders:
         try:
             if not os.path.exists(folder_path):
                 print(f"[WARN] Klasör bulunamadı: {folder_path}")
                 errors.append(f"Klasör bulunamadı: {folder_path}")
                 folder_stats[folder_path] = {"count": 0, "error": "Klasör bulunamadı"}
                 continue

             branch_id = folder_branch_map.get(normalize_path(folder_path))
             if not branch_id:
                 print(f"[WARN] Şube eşleşmesi bulunamadı: {folder_path}")
                 errors.append(f"Şube eşleşmesi bulunamadı: {folder_path}")
                 continue

             pdf_files = list(Path(folder_path).rglob('*.pdf'))
             file_count = len(pdf_files)
             total_files += file_count
             all_pdfs.extend(pdf_files)

             folder_stats[folder_path] = {"count": file_count, "error": None}
             print(f"[SCAN] {folder_path}")
             print(f"       → {file_count} PDF dosyası bulundu")

         except Exception as e:
             print(f"[ERROR] {folder_path} taranırken hata: {e}")
             errors.append(f"{folder_path}: {str(e)}")
             folder_stats[folder_path] = {"count": 0, "error": str(e)}

     # TOPLU KONTROL OPTİMİZASYON: Önce cache'i kontrol et, sadece yeni/değişen dosyaları sunucuya sor
     files_to_check = []
     for pdf in all_pdfs:
         try:
             resolved_path = str(pdf.resolve())
             signature = get_file_signature(str(pdf))
             # Cache'de var ve signature aynıysa sunucuya sorma
             if file_paths_cache.get(resolved_path) == signature:
                 updated_scan_cache["file_paths"][resolved_path] = signature
                 skipped_files += 1
                 continue
             files_to_check.append((pdf, resolved_path, signature))
         except:
             files_to_check.append((pdf, str(pdf.resolve()), None))
     
     print(f"\n[INFO] Cache kontrol edildi: {skipped_files} dosya önbellekte, {len(files_to_check)} kontrol edilecek")

     # Sadece kontrol edilmesi gereken dosyaları sunucuya sor (batch'lere bölerek, şube bazlı)
     existing_file_names_set = set()
     if files_to_check:
         # Dosyaları şubeye göre grupla
         branch_check_groups = {}
         for pdf, resolved_path, signature in files_to_check:
             pdf_folder = normalize_path(str(pdf.parent))
             bid = folder_branch_map.get(pdf_folder)
             if not bid:
                 parent = pdf.parent
                 for _ in range(5):
                     parent = parent.parent
                     parent_normalized = normalize_path(str(parent))
                     if parent_normalized in folder_branch_map:
                         bid = folder_branch_map[parent_normalized]
                         break
             branch_check_groups.setdefault(bid, []).append(normalize_filename(pdf.name))

         for bid, check_names in branch_check_groups.items():
             BATCH_CHECK_SIZE = 100
             for i in range(0, len(check_names), BATCH_CHECK_SIZE):
                 batch_names = check_names[i:i+BATCH_CHECK_SIZE]
                 batch_existing = get_existing_file_names(batch_names, branch_id=bid)
                 existing_file_names_set.update(batch_existing)
                 b_name = branch_name_map.get(bid, bid or '?')
                 print(f"[INFO] {b_name} Batch {i//BATCH_CHECK_SIZE + 1}: {len(batch_existing)} dosya bulundu")
                 if i + BATCH_CHECK_SIZE < len(check_names):
                     time.sleep(0.5)
         print(f"[INFO] ✓ Toplam {len(existing_file_names_set)} mevcut dosya bulundu")

     # Pending uploads'ı files_to_check'den oluştur (cache kontrolü yapıldığı için hızlı)
     for pdf, resolved_path, signature in files_to_check:
         try:
             # Folder map'tan branch ID'yi bul
             folder_path = normalize_path(str(pdf.parent))
             branch_id = folder_branch_map.get(folder_path)

             # Eğer tam match yoksa parent folderları kontrol et
             if not branch_id:
                 parent = pdf.parent
                 for _ in range(5):
                     parent = parent.parent
                     parent_normalized = normalize_path(str(parent))
                     if parent_normalized in folder_branch_map:
                         branch_id = folder_branch_map[parent_normalized]
                         break

             if not branch_id:
                 errors.append(f"Branch bulunamadı: {pdf.name}")
                 continue

             # Toplu kontrol setinde var mı kontrol et
             normalized_pdf_name = normalize_filename(pdf.name)
             if normalized_pdf_name in existing_file_names_set:
                 updated_scan_cache["file_paths"][resolved_path] = signature
                 continue  # Sunucuda var, atla

             # Dosya sunucuda yoksa queue'ye ekle
             # Yeni dosyalar için mtime kontrolü: son 120sn içinde oluşturulmuşsa bekle (rename ihtimali)
             try:
                 file_mtime = os.path.getmtime(str(pdf))
                 file_age = time.time() - file_mtime
                 if file_age < FILE_RENAME_WAIT_SECONDS:
                     remaining = int(FILE_RENAME_WAIT_SECONDS - file_age)
                     print(f"[WAIT-SCAN] {pdf.name} → {remaining}sn daha beklenmeli (isim değişikliği ihtimali), atlanıyor")
                     continue
             except:
                 pass
             b_name = branch_name_map.get(branch_id, '')
             pending_uploads.append((str(pdf), branch_id, resolved_path, signature, b_name))

         except Exception as e:
             print(f"[ERROR] {pdf.name} işlenirken hata: {e}")
             errors.append(f"{pdf.name}: {str(e)}")

    # Toplu yükleme: Parallel batch uploads
    if len(pending_uploads) > 0:
        print(f"\n[INFO] {len(pending_uploads)} yeni dosya yükleniyor...")
        BATCH_SIZE = 3
        for i in range(0, len(pending_uploads), BATCH_SIZE):
            batch = pending_uploads[i:i+BATCH_SIZE]
            for pdf_path, branch_id, resolved_path, signature, b_name in batch:
                if upload_pdf_file(pdf_path, branch_id, existing_file_names_set, branch_name=b_name):
                    updated_scan_cache["file_paths"][resolved_path] = signature
                    uploaded_files += 1
                else:
                    errors.append(f"Yükleme başarısız: {Path(pdf_path).name}")
            # Batch arasında kısa bekle (rate limit)
            if i + BATCH_SIZE < len(pending_uploads):
                time.sleep(2)
    else:
        print(f"\n[INFO] Yeni dosya bulunamadı - tümü sistemde var")

    print(f"\n[INFO] Sunucudan dosya listesi alınıyor...")
    server_files = get_server_files()
    
    # Şube bazlı senkronizasyon: her şube için ayrı ayrı sync yap
    print(f"\n[INFO] Şube bazlı senkronizasyon başlıyor...")
    branch_pdfs = {}
    for pdf in all_pdfs:
        pdf_folder = normalize_path(str(pdf.parent))
        bid = folder_branch_map.get(pdf_folder)
        if not bid:
            parent = pdf.parent
            for _ in range(5):
                parent = parent.parent
                parent_normalized = normalize_path(str(parent))
                if parent_normalized in folder_branch_map:
                    bid = folder_branch_map[parent_normalized]
                    break
        if bid:
            branch_pdfs.setdefault(bid, []).append(pdf)

    for bid, pdfs in branch_pdfs.items():
        b_name = branch_name_map.get(bid, bid)
        folder_file_names = [pdf.name.strip().lower() for pdf in pdfs]
        print(f"[SYNC] {b_name}: {len(folder_file_names)} dosya ile senkronize ediliyor...")
        try:
            response = requests.post(
                SYNC_URL,
                json={"folder_files": folder_file_names, "branch_id": bid},
                headers={'X-Watcher-Token': CONFIG['agent_token']},
                timeout=120
            )

            if response.status_code == 200:
                result = response.json()
                print(f"[OK] {b_name} senkronizasyonu tamamlandı")
                if result.get('removed'):
                    print(f"     → {result['removed']} eski kayıt silindi")
            else:
                print(f"[ERROR] {b_name} senkronizasyonu başarısız: {response.status_code}")
        except Exception as e:
            print(f"[ERROR] {b_name} senkronizasyon hatası: {e}")

    print(f"\n[INFO] Sistem kayıtları kontrol ediliyor...")

    local_counter = Counter()
    local_display_names = {}
    local_paths_by_name = {}
    for pdf in all_pdfs:
        normalized_name = normalize_filename(pdf.name)
        local_counter[normalized_name] += 1
        local_display_names.setdefault(normalized_name, pdf.name)
        local_paths_by_name.setdefault(normalized_name, []).append(str(pdf))

    # Diskte 2+ kez geçen dosyaları raporla
    disk_duplicates = [(name, count) for name, count in local_counter.items() if count > 1]
    if disk_duplicates:
        print(f"\n[DISK-DUP] Diskte {len(disk_duplicates)} farklı isim 2+ kez tekrar ediyor:")
        for name, count in sorted(disk_duplicates, key=lambda x: -x[1]):
            display = local_display_names.get(name, name)
            print(f"  📄 {display} ({count} kopya)")
            for path in local_paths_by_name.get(name, []):
                print(f"      → {path}")
    else:
        print("\n[DISK-DUP] Diskte tekrarlanan dosya yok")

    server_counter = Counter()
    for file_name in server_files:
        normalized_name = normalize_filename(file_name)
        if normalized_name:
            server_counter[normalized_name] += 1

    missing_entries = []
    for normalized_name, local_count in local_counter.items():
        server_count = server_counter.get(normalized_name, 0)
        if local_count > server_count:
            display = local_display_names[normalized_name]
            missing_entries.append((display, local_count - server_count))

    if missing_entries:
       total_missing = sum(diff for _, diff in missing_entries)
       print(f"[WARN] Sistemde eksik görünen dosyalar: {total_missing}")
       for file_name, diff in sorted(missing_entries, key=lambda item: item[0].lower()):
           suffix = f" (eksik adet: {diff})" if diff > 1 else ""
           print(f"       - {file_name}{suffix}")

       # Eksik dosyaları bul ve yeniden yükle - Klasörde direkt ara
       print(f"\n[INFO] Eksik {total_missing} dosya klasörde aranıyor...")
       uploaded_count = 0
       for missing_file_name, _ in missing_entries:
           found = False
           for folder_path in watched_folders:
               if found:
                   break
               try:
                   for pdf_path in Path(folder_path).rglob('*.pdf'):
                       if normalize_filename(pdf_path.name) == normalize_filename(missing_file_name):
                           # En yakın eşleşen branch ID'sini bul
                           pdf_folder = normalize_path(str(pdf_path.parent))
                           branch_id = folder_branch_map.get(pdf_folder)

                           # Eğer tam eşleşme yoksa, parent folderları kontrol et
                           if not branch_id:
                               parent = Path(pdf_path).parent
                               for level in range(5):  # Max 5 level yukarı
                                   parent = parent.parent
                                   parent_normalized = normalize_path(str(parent))
                                   if parent_normalized in folder_branch_map:
                                       branch_id = folder_branch_map[parent_normalized]
                                       break

                           if branch_id:
                               result = upload_pdf_file(str(pdf_path), branch_id, branch_name=branch_name_map.get(branch_id, ''))
                               if result:
                                   updated_scan_cache["file_paths"][str(pdf_path.resolve())] = get_file_signature(str(pdf_path))
                                   print(f"       ✓ {missing_file_name} yüklendi")
                                   uploaded_count += 1

                           found = True
                           break
               except Exception as e:
                   pass

           if not found:
               print(f"       ✗ {missing_file_name} klasörde bulunamadı")
    else:
        print("[OK] Klasördeki tüm dosyalar sistemde görünüyor")

    save_scan_cache(updated_scan_cache)

    print("\n" + "=" * 60)
    print("ÖZET")
    print("=" * 60)
    print(f"Toplam dosya: {total_files}")
    print(f"Yeni/değişen yüklenen: {uploaded_files}")
    print(f"Önbellekten atlanan: {skipped_files}")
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
     for attempt in range(5):
         try:
             print(f"[INFO] Sunucudan yapılandırma indiriliyor... (attempt {attempt+1}/5)")
             response = requests.get(
                 CONFIG['config_url'],
                 headers={'X-Watcher-Token': CONFIG['agent_token']},
                 timeout=45
             )

             print(f"[DEBUG-CONFIG] Response status: {response.status_code}")

             if response.status_code == 200:
                 config_data = response.json()
                 print(f"[OK] {len(config_data.get('branches', []))} şube bulundu")
                 return config_data

             # Rate limit veya temporary server errors -> retry
             is_rate_limit = response.status_code == 429 or "rate limit" in response.text.lower()
             is_temp_error = response.status_code in [500, 502, 503, 504]

             print(f"[DEBUG-CONFIG] is_rate_limit={is_rate_limit}, is_temp_error={is_temp_error}, status={response.status_code}")

             if (is_rate_limit or is_temp_error) and attempt < 4:
                 delay = 3000 * (attempt + 1)
                 reason = "Rate limit" if is_rate_limit else f"Server error ({response.status_code})"
                 print(f"[RETRY] {reason}, {delay/1000:.1f}s sonra yeniden dene...")
                 time.sleep(delay / 1000)
                 continue

             print(f"[ERROR] Yapılandırma indirilemedi: {response.status_code}")
             print(f"[DEBUG] Response: {response.text[:200]}")
             return None

         except (requests.exceptions.Timeout, requests.exceptions.ReadTimeout, requests.exceptions.ConnectionError):
             print(f"[DEBUG-CONFIG-EXC] Timeout/Connection hatası")
             if attempt < 4:
                 delay = 3000 * (attempt + 1)
                 print(f"[RETRY] Bağlantı hatası, {delay/1000:.1f}s sonra yeniden dene...")
                 time.sleep(delay / 1000)
                 continue
             print(f"[ERROR] Yapılandırma indirme bağlantı hatası")
             return None

         except Exception as e:
             print(f"[DEBUG-CONFIG-EXC] Exception: {type(e).__name__}: {str(e)[:50]}")
             if attempt < 4:
                 delay = 2000 * (attempt + 1)
                 print(f"[RETRY] Hata, {delay/1000:.1f}s sonra yeniden dene...")
                 time.sleep(delay / 1000)
                 continue
             print(f"[ERROR] Yapılandırma indirme hatası: {e}")
             return None

     return None

def check_yandex_disk_status(watched_folders):
    """
    Yandex Disk'in çalışıp çalışmadığını ve senkronize olduğunu teyit et.
    İzlenen klasörlerden herhangi biri Yandex Disk altındaysa kontrol yapılır.
    Sonuçları bir dict olarak döner (sunucuya heartbeat ile gönderilir).
    """
    print("\n" + "=" * 60)
    print("YANDEX DISK DURUM KONTROLÜ")
    print("=" * 60)

    result_status = {
        "checked": False,
        "process_running": False,
        "status_file_age_minutes": None,
        "yandex_folders_total": 0,
        "yandex_folders_accessible": 0,
        "yandex_folders_empty": 0,
        "overall_ok": True,
        "message": ""
    }

    # İzlenen klasörlerin Yandex Disk altında olup olmadığını anla
    yandex_paths = []
    for folder in watched_folders:
        folder_lower = str(folder).lower()
        if 'yandex' in folder_lower or 'yandexdisk' in folder_lower:
            yandex_paths.append(folder)

    if not yandex_paths:
        print("[INFO] İzlenen klasörler Yandex Disk altında değil, kontrol atlanıyor")
        result_status["message"] = "Yandex Disk klasörü tespit edilmedi"
        return result_status

    result_status["checked"] = True
    result_status["yandex_folders_total"] = len(yandex_paths)
    print(f"[INFO] {len(yandex_paths)} Yandex Disk klasörü tespit edildi")

    # 1) Yandex Disk işleminin (process) çalışıp çalışmadığını kontrol et
    process_running = False
    try:
        if sys.platform == 'win32':
            import subprocess
            result = subprocess.run(
                ['tasklist', '/FI', 'IMAGENAME eq YandexDisk*.exe'],
                capture_output=True, text=True, timeout=10
            )
            if 'YandexDisk' in result.stdout:
                process_running = True
                print("[OK] Yandex Disk işlemi (process) çalışıyor")
            else:
                print("[UYARI] Yandex Disk işlemi (process) bulunamadı!")
        else:
            import subprocess
            result = subprocess.run(['pgrep', '-fi', 'yandex'], capture_output=True, text=True, timeout=5)
            if result.stdout.strip():
                process_running = True
                print("[OK] Yandex Disk işlemi çalışıyor")
            else:
                print("[UYARI] Yandex Disk işlemi bulunamadı")
    except Exception as e:
        print(f"[WARN] Process kontrolü yapılamadı: {e}")
    result_status["process_running"] = process_running

    # 2) Yandex Disk durum dosyasını kontrol et (Windows)
    try:
        if sys.platform == 'win32':
            local_appdata = os.environ.get('LOCALAPPDATA', '')
            possible_status_files = [
                Path(local_appdata) / 'Yandex' / 'YandexDisk2' / 'status.dat',
                Path(local_appdata) / 'Yandex' / 'YandexDisk' / 'status.dat',
            ]
            for status_file in possible_status_files:
                if status_file.exists():
                    mtime = status_file.stat().st_mtime
                    age_minutes = (time.time() - mtime) / 60
                    result_status["status_file_age_minutes"] = round(age_minutes, 1)
                    if age_minutes < 10:
                        print(f"[OK] Yandex Disk durum dosyası güncel ({age_minutes:.1f} dakika önce)")
                    else:
                        print(f"[UYARI] Yandex Disk durum dosyası {age_minutes:.0f} dakikadır güncellenmemiş!")
                    break
            else:
                print("[INFO] Yandex Disk durum dosyası bulunamadı")
    except Exception as e:
        print(f"[WARN] Durum dosyası kontrolü yapılamadı: {e}")

    # 3) İzlenen Yandex klasörlerinin gerçekten okunabilir ve dolu olduğunu kontrol et
    accessible_count = 0
    empty_count = 0
    for folder in yandex_paths:
        try:
            if not os.path.exists(folder):
                print(f"[HATA] Klasör erişilemez: {folder}")
                continue
            entries = os.listdir(folder)
            if not entries:
                print(f"[UYARI] Klasör BOŞ — Yandex Disk senkronize değil olabilir: {folder}")
                empty_count += 1
            else:
                accessible_count += 1
                print(f"[OK] {folder} → {len(entries)} öğe görünüyor")
        except PermissionError:
            print(f"[HATA] Klasöre erişim izni yok: {folder}")
        except Exception as e:
            print(f"[HATA] {folder}: {e}")

    result_status["yandex_folders_accessible"] = accessible_count
    result_status["yandex_folders_empty"] = empty_count

    # Karar ver
    if empty_count == len(yandex_paths):
        result_status["overall_ok"] = False
        result_status["message"] = f"Tüm {len(yandex_paths)} Yandex klasörü boş - senkronizasyon sorunu olabilir"
        print("\n[KRİTİK] Tüm Yandex Disk klasörleri boş görünüyor!")
        print("         Yandex Disk uygulamasının çalıştığından ve senkronize olduğundan emin olun.")
        answer = input("\nYine de devam etmek istiyor musunuz? (e/h): ").strip().lower()
        if answer not in ('e', 'evet', 'y', 'yes'):
            print("[INFO] Kullanıcı tarafından iptal edildi.")
            sys.exit(1)
        return result_status

    if not process_running:
        result_status["overall_ok"] = False
        result_status["message"] = "Yandex Disk process'i çalışmıyor"
    elif empty_count > 0:
        result_status["overall_ok"] = False
        result_status["message"] = f"{empty_count}/{len(yandex_paths)} Yandex klasörü boş"
    else:
        result_status["message"] = f"{accessible_count}/{len(yandex_paths)} Yandex klasörü erişilebilir ve dolu"

    print(f"\n[ÖZET] {result_status['message']}")
    print("=" * 60)
    return result_status


def get_server_files():
    try:
        response = requests.get(
            SERVER_FILES_URL,
            headers={'X-Watcher-Token': CONFIG['agent_token']},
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

     print("[INFO] Sunucu başlangıç için bekleniyor...")
     time.sleep(8)

     config_data = load_config()
    if not config_data:
        print("\n[ERROR] Yapılandırma yüklenemedi. Lütfen CONFIG değerlerini kontrol edin.")
        sys.exit(1)
    
    observer = Observer()
    watched_folders = []
    folder_branch_map = {}
    branch_name_map = {}  # branch_id -> branch_name
    
    for branch in config_data.get('branches', []):
        branch_name = branch.get('name', 'Bilinmeyen')
        branch_id = branch.get('id')
        branch_name_map[branch_id] = branch_name
        for folder_path in branch.get('folder_paths', []):
            if not os.path.exists(folder_path):
                print(f"[WARN] Klasör bulunamadı: {folder_path} ({branch_name})")
                continue
            
            folder_branch_map[normalize_path(folder_path)] = branch_id
            event_handler = PDFEventHandler(folder_branch_map, folder_path, branch_id, branch_name)
            observer.schedule(event_handler, folder_path, recursive=True)
            watched_folders.append(folder_path)
            print(f"[WATCH] {folder_path} [{branch_name}] (rekursif: tüm alt klasörler dahil)")
    
    if not watched_folders:
        print("\n[ERROR] İzlenecek klasör bulunamadı.")
        sys.exit(1)
    
    # Yandex Disk'in çalıştığını ve senkronize olduğunu teyit et
    yandex_status = check_yandex_disk_status(watched_folders)
    
    scan_and_sync(watched_folders, folder_branch_map, branch_name_map)
    
    print(f"\n[OK] {len(watched_folders)} klasör izleniyor...")
    print(f"BİLGİ: '{CACHE_FILE}' dosyası silinirse veya script başka bir PC'ye taşınırsa,")
    print("       mevcut dosyalar sunucuya sorulacak ve gereksiz yükleme yapılmayacaktır.")
    print("Yeni PDF dosyaları otomatik olarak yüklenecektir.")
    print("Çıkmak için CTRL+C tuşuna basın.\n")
    
    observer.start()
    
    # Heartbeat thread
    import socket
    watcher_id = socket.gethostname()
    
    def send_heartbeat():
        print(f"[DEBUG] send_heartbeat() thread başladı")
        while True:
            try:
                print(f"[DEBUG] Heartbeat POST gönderiyor... URL={HEARTBEAT_URL[:50]}...")
                response = requests.post(
                    HEARTBEAT_URL,
                    json={
                        "watcher_id": watcher_id,
                        "version": WATCHER_VERSION,
                        "watched_folders": len(watched_folders),
                        "yandex_status": yandex_status
                    },
                    headers={'X-Watcher-Token': CONFIG['agent_token']},
                    timeout=45
                )
                print(f"[DEBUG] Response status: {response.status_code}")
                if response.status_code == 200:
                    print(f"[HEARTBEAT] ✓ Başarılı")
                else:
                    print(f"[HEARTBEAT] ✗ HTTP {response.status_code}")
                    print(f"[DEBUG] Response text: {response.text[:100]}")
            except Exception as e:
                print(f"[HEARTBEAT] ✗ Hata: {str(e)[:50]}")
            print(f"[DEBUG] {HEARTBEAT_INTERVAL}s beklenecek...")
            time.sleep(HEARTBEAT_INTERVAL)
    
    heartbeat_thread = threading.Thread(target=send_heartbeat, daemon=True)
    heartbeat_thread.daemon = True
    heartbeat_thread.start()
    print(f"[OK] Heartbeat başlatıldı (her {HEARTBEAT_INTERVAL}s)")
    print(f"[DEBUG] Heartbeat thread is_alive: {heartbeat_thread.is_alive()}")
    
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n[INFO] Kapatılıyor...")
        observer.stop()
    except Exception as e:
        print(f"\n[ERROR] Beklenmedik hata: {e}")
        observer.stop()
    finally:
        observer.join()
        print("[OK] Script durduruldu.")

if __name__ == '__main__':
    main()