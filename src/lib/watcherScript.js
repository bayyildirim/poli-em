// Watcher.py script content - maintained as a JS string for download
// Versiyon DB'den (AppSettings) okunur, script içinde __VERSION__ placeholder kullanılır
// FALLBACK_VERSION: sadece DB'den çekilemezse kullanılır, güncellemeye gerek YOK

const VERSION_PLACEHOLDER = '__WATCHER_VERSION__';

export let WATCHER_VERSION = 'watcher-v2026.09.14-95'; // sadece UI badge için fallback

export function getWatcherScriptContent() {
  return `#!/usr/bin/env python3
"""
PoliçeVeri PDF Watcher - Otomatik klasör izleme ve senkronizasyon scripti
Sürüm: ${VERSION_PLACEHOLDER}
Bilgisayarınızda arka planda çalışır ve belirlediğiniz klasörleri izler.
"""

import os
import sys
import json
import time
import threading
import re
import py_compile
from pathlib import Path

# Windows: Konsol penceresinde "QuickEdit Mode" kapat — kullanıcı pencereye
# tıklayınca script DONUYOR/DURUYOR ve sonra kapanmış gibi görünüyor. Bu satırlar
# o davranışı engelliyor.
# Ayrıca ANSI/VT100 renk kodlarını etkinleştir (Windows varsayılan olarak kapalı).
if sys.platform == 'win32':
    try:
        import ctypes
        kernel32 = ctypes.windll.kernel32
        STD_INPUT_HANDLE = -10
        STD_OUTPUT_HANDLE = -11
        STD_ERROR_HANDLE = -12
        ENABLE_QUICK_EDIT = 0x0040
        ENABLE_INSERT_MODE = 0x0020
        ENABLE_EXTENDED_FLAGS = 0x0080
        ENABLE_VIRTUAL_TERMINAL_PROCESSING = 0x0004

        # ANSI renk desteğini stdout ve stderr için aç
        for _h in (STD_OUTPUT_HANDLE, STD_ERROR_HANDLE):
            _handle = kernel32.GetStdHandle(_h)
            _mode = ctypes.c_ulong()
            if kernel32.GetConsoleMode(_handle, ctypes.byref(_mode)):
                kernel32.SetConsoleMode(_handle, _mode.value | ENABLE_VIRTUAL_TERMINAL_PROCESSING)

        # QuickEdit Mode kapat
        handle = kernel32.GetStdHandle(STD_INPUT_HANDLE)
        mode = ctypes.c_ulong()
        if kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
            new_mode = mode.value & ~(ENABLE_QUICK_EDIT | ENABLE_INSERT_MODE)
            new_mode |= ENABLE_EXTENDED_FLAGS
            kernel32.SetConsoleMode(handle, new_mode)
    except Exception:
        pass

try:
    import requests
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
except ImportError as e:
    print("\\n" + "!" * 60)
    print(f"[KRİTİK HATA] Gerekli bir modül eksik: {e}")
    print("Lütfen CMD (Komut İstemi) açıp şu komutu çalıştırın:")
    print("pip install requests watchdog")
    print("!" * 60 + "\\n")
    input("Pencereyi kapatmak için Enter'a basın...")
    sys.exit(1)

CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "YONETICI_TOKENI",  # Yönetici hesabıyla Watcher kurulum sayfasındaki değeri buraya yapıştırın
}

PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdfV10"
PUSH_FALLBACK_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdfV10"
CREATE_URL = "https://pdf-pulse-track.base44.app/api/functions/createPolicyRecord"
DELETE_FILE_URL = "https://pdf-pulse-track.base44.app/api/functions/deleteFileRecord"
WATCHER_UPDATE_URL = "https://pdf-pulse-track.base44.app/api/functions/getWatcherUpdate"
LOG_CHANGE_URL = "https://pdf-pulse-track.base44.app/api/functions/logFileChange"
GET_EXISTING_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getExistingFileNames"
GET_SERVER_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/getServerFiles"
REPORT_DISK_FILES_URL = "https://pdf-pulse-track.base44.app/api/functions/reportDiskFiles"
HEARTBEAT_URL = "https://pdf-pulse-track.base44.app/api/functions/watcherHeartbeat"
WATCHER_VERSION = "${VERSION_PLACEHOLDER}"
HEARTBEAT_INTERVAL_SECONDS = 300  # 5 dakikada bir heartbeat gönder
REVERSE_SYNC_EVERY_N_SCANS = 6  # Her 6 periyodik taramada bir (6x5dk=30dk) reverse-sync çalışır
CACHE_FILE = Path(__file__).with_name("watcher_scan_cache.json")
FAILED_FILE = Path(__file__).with_name("watcher_failed_queue.json")
REQUEST_GAP_SECONDS = 2.5
RETRY_INTERVAL_SECONDS = 300
PERIODIC_SCAN_INTERVAL_SECONDS = 300
_request_lock = threading.Lock()
_last_request_at = 0.0
_missing_folder_count = 0  # Yapılandırmada olup diskte bulunamayan klasör sayısı (silme güvenliği için)
_upload_progress = {
    "total": 0,
    "current": 0,
}
_upload_timing_stats = {
    "count": 0,
    "total_time": 0.0,
    "max_time": 0.0,
    "retry_count": 0,
    "last_summary_at": 0,
}

# ANSI renk kodları — konsolda upload durumu renkli gösterilsin
GREEN = "\\033[92m"
YELLOW = "\\033[93m"
RED = "\\033[91m"
BLUE = "\\033[94m"
RESET = "\\033[0m"
_print_lock = threading.Lock()
# JSON durum dosyaları (cache + failed queue) paralel worker'lardan aynı anda yazılıyordu.
_state_file_lock = threading.RLock()
_progress_lock = threading.Lock()
_ocr_init_lock = threading.Lock()
# EasyOCR readtext thread-safe değil ve 300 DPI render CPU'yu tüketiyor —
# 4 upload worker aynı anda OCR yapınca makine kilitleniyordu. Tek seferde bir OCR.
_ocr_run_lock = threading.Lock()


def set_upload_progress(total, current=0):
    with _progress_lock:
        _upload_progress["total"] = max(int(total), 0)
        _upload_progress["current"] = max(int(current), 0)


def increment_upload_progress():
    with _progress_lock:
        _upload_progress["current"] = max(_upload_progress["current"], _upload_progress["total"]) + 1
        _upload_progress["total"] = max(_upload_progress["total"], _upload_progress["current"])
        return _upload_progress["current"], _upload_progress["total"]


def record_upload_timing(elapsed, retries=0):
    """Her 20 dosyada bir ortalama hız özeti yazdır."""
    s = _upload_timing_stats
    with _progress_lock:
        s["count"] += 1
        s["total_time"] += elapsed
        if elapsed > s["max_time"]:
            s["max_time"] = elapsed
        s["retry_count"] += retries
        should_summarize = s["count"] - s["last_summary_at"] >= 20
        if should_summarize:
            s["last_summary_at"] = s["count"]
            avg = s["total_time"] / s["count"]
            count, max_time, retry_total = s["count"], s["max_time"], s["retry_count"]
    if should_summarize:
        with _print_lock:
            print(f"\\n{BLUE}[STATS] {count} dosya — avg: {avg:.1f}s, max: {max_time:.1f}s, retry: {retry_total}{RESET}", flush=True)


def get_upload_progress_label():
    total = _upload_progress.get("total", 0)
    current = _upload_progress.get("current", 0)
    if total > 0 and current > 0:
        return f" [{total}-{current}]"
    return ""


# ============================================================================
# OCR (EasyOCR) - Taranmış PDF'lerden metin çıkarma (kredi tasarrufu)
# ============================================================================

_ocr_reader = None
_ocr_initialized = False

def get_ocr_reader():
    """EasyOCR reader'ı lazy olarak başlat (ilk çağrıda model indirir)"""
    global _ocr_reader, _ocr_initialized
    # 4 paralel worker aynı anda Reader kurmaya çalışınca model indirme yarışı
    # yaşanıyor ve RAM 4'e katlanıyordu — tek sefer, kilit altında kur.
    with _ocr_init_lock:
        if _ocr_initialized:
            return _ocr_reader
        _ocr_initialized = True
        try:
            import easyocr
            _ocr_reader = easyocr.Reader(['tr', 'en'], gpu=False)
            print(f"{GREEN}[OCR] EasyOCR başlatıldı (tr+en, CPU modu){RESET}", flush=True)
            return _ocr_reader
        except ImportError:
            print(f"{YELLOW}[WARN] EasyOCR kurulu değil. Taranmış PDF'ler için vision LLM kullanılacak.{RESET}", flush=True)
            print(f"        Kurmak için: pip install easyocr PyMuPDF Pillow numpy", flush=True)
            return None
        except Exception as e:
            print(f"{YELLOW}[WARN] EasyOCR başlatılamadı: {e}{RESET}", flush=True)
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
        # PyMuPDF 1.24+ 'fitz' adını kullanımdan kaldırıyor → önce pymupdf dene
        import warnings as _w
        _w.filterwarnings("ignore", message=".*fitz.*deprecated.*")
        try:
            import pymupdf as fitz
        except ImportError:
            import fitz
        doc = fitz.open(file_path)
        pages_text = []
        for page_num in range(min(len(doc), 5)):
            page = doc[page_num]
            page_text = page.get_text("text") or ''
            if page_text.strip():
                pages_text.append(page_text.strip())
        doc.close()
        text = '\\n\\n'.join(pages_text).strip() if pages_text else None
    except ImportError:
        pass
    except Exception:
        pass

    # Dijital metin yeterli ise OCR yapma
    if text and len(text) >= 800:
        return text

    # Adım 2: Dijital metin yetersiz — EasyOCR ile taranmış PDF'i oku
    print(f"{BLUE}[OCR] {file_name} → dijital metin yetersiz ({len(text or '')} karakter), OCR deneniyor...{RESET}")
    reader = get_ocr_reader()
    if not reader:
        return None

    try:
        import warnings as _w
        _w.filterwarnings("ignore", message=".*fitz.*deprecated.*")
        try:
            import pymupdf as fitz
        except ImportError:
            import fitz
        import io
        import numpy as np
        from PIL import Image

        doc = fitz.open(file_path)
        all_text = []
        with _ocr_run_lock:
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
        ocr_text = '\\n\\n'.join(all_text).strip()

        if ocr_text and len(ocr_text) >= 100:
            print(f"{GREEN}[OCR] {file_name} → OCR başarılı ({len(ocr_text)} karakter){RESET}")
            return ocr_text
        else:
            print(f"{YELLOW}[OCR] {file_name} → OCR yetersiz ({len(ocr_text)} karakter){RESET}")
            return None
    except ImportError:
        print(f"{YELLOW}[WARN] PyMuPDF/Pillow/numpy kurulu değil. OCR yapılamıyor.{RESET}")
        print(f"        Kurmak için: pip install PyMuPDF Pillow numpy")
        return None
    except Exception as e:
        print(f"{YELLOW}[OCR] {file_name} → OCR hatası: {e}{RESET}")
        return None


def _tr_upper_keep_length(text):
    """Türkçe kurallı büyük harf — karakter sayısını DEĞİŞTİRMEZ (indeks eşleme için şart)."""
    out = []
    for ch in text:
        if ch == 'i':
            out.append('İ')
        elif ch == 'ı':
            out.append('I')
        else:
            u = ch.upper()
            out.append(u if len(u) == 1 else ch)
    return ''.join(out)


_ASCII_FOLD = str.maketrans('İÇĞÖŞÜ', 'ICGOSU')

# Tutar: hem TR (17.222,28) hem US (17,222.28) formatı; öncesinde/sonrasında rakam olmasın
_AMOUNT_RE = r'(?<![\\d.,])(-?(?:\\d+[.,]\\d{2}(?!\\d)|\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?))(?![\\d.,])'
_DATE_RE = r'(\\d{2}[./-]\\d{2}[./-]\\d{4}|\\d{4}-\\d{2}-\\d{2})'
# Etiket ile değer arasında: boşluk, iki nokta, en fazla bir satır sonu (tablo düzeni)
_SEP = r'[ \\t:.=]*\\n?[ \\t:.=]*'
_NAME_STOPWORDS = {
    'BILGILERI', 'UNVANI', 'UNVAN', 'ADI', 'SOYADI', 'SIGORTALI', 'SIGORTALININ', 'SIGORTA',
    'ETTIREN', 'TC', 'TCKN', 'KIMLIK', 'NO', 'ADRES', 'ADRESI', 'VERGI', 'TEL', 'TELEFON',
    'DAIRESI', 'NUMARASI', 'ILCE', 'IL', 'MAH', 'CAD', 'SOK',
}


def _parse_amount(raw):
    """'17,222.28' → 17222.28 ; '6.066,03' → 6066.03 ; '1500.50' → 1500.5 ; '5,000' → 5000."""
    s = str(raw).strip().replace(' ', '')
    neg = s.startswith('-')
    s = s.lstrip('-')
    if ',' in s and '.' in s:
        if s.rfind(',') > s.rfind('.'):
            s = s.replace('.', '').replace(',', '.')
        else:
            s = s.replace(',', '')
    elif ',' in s:
        head, _, tail = s.rpartition(',')
        s = (head.replace(',', '') + '.' + tail) if len(tail) == 2 else s.replace(',', '')
    elif '.' in s:
        head, _, tail = s.rpartition('.')
        s = (head.replace('.', '') + '.' + tail) if len(tail) == 2 else s.replace('.', '')
    try:
        value = float(s)
    except ValueError:
        return None
    return -value if neg else value


def extract_fields_with_regex(text, file_name):
    """PDF metninden regex ile alanlari cikarir. LLM cagrisi yapmadan kredisiz calisir.
    Basarili olursa dict, olmazsa bos dict doner.
    Kural: emin olunamayan alan BOŞ bırakılır (sunucu LLM ile tamamlar). Yanlış değer
    yazmak, boş bırakmaktan çok daha zararlı — kayıt 'tamamlandı' olup raporu bozuyor."""
    import re
    from datetime import datetime as _dt

    result = {}
    if not text or len(text) < 50:
        return result

    # text_tr: Türkçe harfler korunur (çıktı için) — text_up: ASCII (arama için).
    # İkisi de aynı uzunlukta → text_up'ta bulunan indeks text_tr'de aynı yeri gösterir.
    text_tr = _tr_upper_keep_length(text)
    text_up = text_tr.translate(_ASCII_FOLD)
    fname_up = _tr_upper_keep_length(str(file_name or '')).translate(_ASCII_FOLD)

    # --- PLAKA ---
    # Sadece PLAKA etiketinin yanındaki, aynı satırdaki TAM plaka (16 EU 344). Satır
    # sonuna taşan eşleşmeler "16YK" gibi yarım plaka üretiyordu.
    plate_match = re.search(r'PLAKA(?:\\s*NO)?' + _SEP + r'(\\d{2}[ \\t]?[A-Z]{1,3}[ \\t]?\\d{2,5})(?![\\dA-Z])', text_up)
    if plate_match:
        plate = re.sub(r'\\s+', '', plate_match.group(1))
        if re.fullmatch(r'\\d{2}[A-Z]{1,3}\\d{2,5}', plate):
            result['plaka'] = plate
    if 'plaka' not in result:
        fn_plate = re.search(r'(?<![A-Z\\d])(\\d{2}[A-Z]{1,3}\\d{2,5})(?![A-Z\\d])', fname_up)
        if fn_plate:
            result['plaka'] = fn_plate.group(1)

    # --- POLICE NO ---
    # Etiketsiz tahmin YOK. "SBM POLİÇE NO" farklı bir numaradır — atla.
    for pm in re.finditer(r'(?:POLICE|POLI[CÇ]E)\\s*(?:NO|NUMARASI)(?:\\s*/\\s*ZEYIL\\s*NO)?' + _SEP + r'([A-Z]{0,2}-?\\d[\\d\\-/]{5,24})', text_up):
        before = text_up[max(0, pm.start() - 6):pm.start()]
        if 'SBM' in before:
            continue
        candidate = pm.group(1).strip('-/')
        if len(re.sub(r'\\D', '', candidate)) >= 6:
            result['police_no'] = candidate
            break

    # --- DASK POLICE NO (DASK poliçelerine özel ayrı alan) ---
    dask_match = re.search(r'DASK\\s*POLICE\\s*NO' + _SEP + r'(\\d{6,12})', text_up)
    if dask_match:
        result['dask_police_no'] = dask_match.group(1)

    # --- BRUT PRIM ---
    # Önce "BRÜT PRİM <tutar>" (TOPLAM BRÜT PRİM öncelikli), sonra "<tutar> BRÜT PRİM"
    # (tablo düzeninde değer etiketten önce gelir). Genel "TL'li herhangi bir tutar"
    # tahmini KALDIRILDI — rastgele vergi/komisyon tutarını prim sanıyordu.
    prim_val = None
    prim_label = r'(?:TOPLAM\\s*)?BRUT\\s*PRIM(?:I|\\s*TUTARI)?(?:\\s*\\((?:TL|TRY)\\))?'
    for pat in (
        r'TOPLAM\\s*BRUT\\s*PRIM(?:I|\\s*TUTARI)?(?:\\s*\\((?:TL|TRY)\\))?' + _SEP + _AMOUNT_RE,
        prim_label + _SEP + _AMOUNT_RE,
        _AMOUNT_RE + r'\\s*(?:TL|TRY)?\\s*' + prim_label,
    ):
        m = re.search(pat, text_up)
        if m:
            prim_val = _parse_amount(m.group(1))
            if prim_val is not None:
                break
    if prim_val is not None:
        result['brüt_prim'] = prim_val

    # --- PARA BIRIMI ---
    if re.search(r'\\b(EUR|EURO)\\b', text_up):
        result['para_birimi'] = 'EUR'
    elif re.search(r'\\b(USD|DOLAR)\\b', text_up):
        result['para_birimi'] = 'USD'
    else:
        result['para_birimi'] = 'TRY'

    # --- TARIHLER ---
    def _normalize_date(date_str):
        for fmt in ['%d.%m.%Y', '%d-%m-%Y', '%d/%m/%Y']:
            try:
                return _dt.strptime(date_str, fmt).strftime('%Y-%m-%d')
            except:
                pass
        return date_str

    tanzim_match = re.search(r'(?:TANZIM|DUZENLEME\\s*TARIHI)' + _SEP + _DATE_RE, text_up)
    if tanzim_match:
        result['tanzim_tarihi'] = _normalize_date(tanzim_match.group(1))

    baslangic_match = re.search(r'(?:BASLANGIC\\s*TARIHI|BASLAMA\\s*TARIHI|BASLANGIC)' + _SEP + _DATE_RE, text_up)
    if baslangic_match:
        result['baslangic_tarihi'] = _normalize_date(baslangic_match.group(1))
    elif 'tanzim_tarihi' in result:
        result['baslangic_tarihi'] = result['tanzim_tarihi']

    bitis_match = re.search(r'(?:BITIS\\s*TARIHI|BITIM\\s*TARIHI|SONA\\s*ERME\\s*TARIHI|BITIS)' + _SEP + _DATE_RE, text_up)
    if bitis_match:
        result['bitis_tarihi'] = _normalize_date(bitis_match.group(1))

    # --- ADI SOYADI ---
    # Değer TEK SATIRDA aranır (satır sonu geçilmez → "AHMET YILMAZ\\nTCKN" hatası biter).
    # Etiket kelimesine (TC, KIMLIK, ADRES, VERGI...) rastlanınca isim orada kesilir.
    # Türkçe harfler korunur (text_tr'den alınır).
    name_label = r'(?:ADI\\s*SOYADI|AD\\s*SOYAD|SIGORTALI(?:NIN)?\\s*ADI|SIGORTA\\s*ETTIREN)(?:\\s*/\\s*UNVANI?)?'
    for nm in re.finditer(name_label + _SEP + r'([A-Z][A-Z.\\-]*(?:[ \\t]+[A-Z][A-Z.\\-]*){1,6})', text_up):
        start = nm.start(1)
        tokens_up = nm.group(1).split()
        kept = []
        for tok in tokens_up:
            if tok.strip('.-') in _NAME_STOPWORDS:
                break
            kept.append(tok)
        if len(kept) < 2:
            continue
        kept_len = len(' '.join(tokens_up[:len(kept)]))
        # text_up'taki konum text_tr'de aynı — boşluk sayısı korunmuş olsun diye
        # orijinal aralığı (birden fazla boşluk olabilir) yeniden hesapla
        seg_up = nm.group(1)
        idx = 0
        for _ in range(len(kept)):
            mt = re.compile(r'[A-Z][A-Z.\\-]*').search(seg_up, idx)
            idx = mt.end()
        candidate = re.sub(r'[ \\t]+', ' ', text_tr[start:start + idx]).strip()
        if len(candidate) >= 5:
            result['adi_soyadi'] = candidate
            break

    # --- DESCRIPTION (Türkçe harfler korunarak) ---
    pos = 0
    for line_up in text_up.splitlines():
        stripped = line_up.strip()
        if len(stripped) > 20 and 'SIGORTA' in stripped and ('POLICE' in stripped or 'SIGORTASI' in stripped):
            lead = len(line_up) - len(line_up.lstrip())
            result['description'] = re.sub(r'\\s+', ' ', text_tr[pos + lead:pos + lead + len(stripped)]).strip()
            break
        pos += len(line_up) + 1
    if 'description' not in result:
        desc_match = re.search(r'([A-Z ]{10,80}SIGORTA\\s*(?:POLICE|SIGORTASI))', text_up)
        if desc_match:
            result['description'] = re.sub(r'\\s+', ' ', text_tr[desc_match.start(1):desc_match.end(1)]).strip()

    # --- BELGE TURU ---
    # Güçlü sinyal ara (ZEYILNAME / ZEYIL NO / ZEYIL TARIHI). Ayrıca iptal/iade/fesih
    # belgeleri (dosya adı veya metin) her zaman eksi primli zeyildir.
    is_zeyil = bool(re.search(r'ZEYILNAME|ZEYIL\\s*(?:NO|NUMARASI|TARIHI|TIPI|TURU)', text_up))
    is_cancel = bool(re.search(r'\\b(IPTAL|IADE|FESIH|TENZIL)\\b', fname_up)) or bool(
        re.search(r'(IPTAL|FESIH)\\s*(?:ZEYIL|ZEYLI|ZEYILNAME|BELGESI)', text_up)
    )
    if is_cancel:
        is_zeyil = True
        if result.get('brüt_prim') is not None:
            result['brüt_prim'] = -abs(result['brüt_prim'])
    if is_zeyil:
        result['police_zeyil_adi'] = 'Zeyil'
        result['document_type'] = 'Zeyil'
    else:
        result['police_zeyil_adi'] = 'Poliçe'
        result['document_type'] = 'Poliçe'

    # --- ZEYIL NO ---
    zeyil_no_match = re.search(r'(?:ZEYIL\\s*NO|EK\\s*BELGE\\s*NO)' + _SEP + r'(\\d{1,3})(?!\\d)', text_up)
    if zeyil_no_match and is_zeyil:
        result['zeyil_no'] = zeyil_no_match.group(1)
    else:
        result['zeyil_no'] = None

    result['zeyil_konusu'] = None

    # --- KUR ---
    kur_match = re.search(r'(?:KUR|DOVIZ\\s*KURU)' + _SEP + r'(\\d+[.,]\\d+)', text_up)
    if kur_match and result.get('para_birimi') != 'TRY':
        try:
            result['kur'] = float(kur_match.group(1).replace(',', '.'))
        except:
            result['kur'] = 1
    else:
        result['kur'] = 1

    # --- ZEYIL TURU ---
    if is_zeyil and result.get('brüt_prim') is not None:
        prim = result['brüt_prim']
        if prim == 0:
            result['zeyil_type'] = 'zero'
        elif prim < 0:
            result['zeyil_type'] = 'minus'
        else:
            result['zeyil_type'] = 'plus'

    return result


def normalize_path(path):
    return str(Path(path).resolve()).lower()


def normalize_filename(name):
    s = str(name).strip()
    # Türkçe harf uyuşmazlıkları için basit bir normalizasyon
    s = s.replace('İ', 'i').replace('I', 'i').replace('ı', 'i')
    return s.lower()


def norm_match_name(name):
    """Sunucu-disk orphan karşılaştırması için AGRESİF normalizasyon.
    reportDiskFiles fonksiyonundaki normName ile birebir aynı olmalı:
    - Türkçe İ/I/ı → i, küçük harf
    - .PDF/.pdf ve fazla noktalar (tss..pdf) temizlenir
    - Baştaki TÜM sıra numarası blokları (20-07a---, 282-24-05n--- gibi) tekrar tekrar atılır
    - Kalan tüm tire ve boşluk grupları tek boşluğa indirilir (20-07A--- ≡ 20-07A- ≡ 07A )"""
    s = str(name or '').replace('İ', 'i').replace('I', 'i').replace('ı', 'i').lower()
    s = re.sub(r'\\.+pdf$', '', s)  # "tss..pdf" gibi fazla noktaları da temizle
    prev = None
    while prev != s:
        prev = s
        s = re.sub(r'^\\s*\\d{1,4}[a-zçğıöşü]?\\s*[-–—]+\\s*', '', s)
    s = re.sub(r'[-–—\\s]+', ' ', s).strip()
    return s


def to_upper_pdf_name(file_path):
    file_name = os.path.basename(file_path)
    stem, _ = os.path.splitext(file_name)
    # Python upper() Türkçe i/ı dönüşümlerinde JS ile tam uymayabilir, o yüzden JS'in yaptığına benzer bir upper alıyoruz
    stem = stem.replace('i', 'I').replace('ı', 'I')
    return stem.strip().upper() + ".pdf"


def get_file_signature(file_path):
    stats = os.stat(file_path)
    return {
        "size": stats.st_size,
        "mtime": int(stats.st_mtime),
    }


def load_json_file(path_obj):
    if not path_obj.exists():
        return {}

    try:
        with open(path_obj, "r", encoding="utf-8") as file_handle:
            data = json.load(file_handle)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_json_file(path_obj, payload):
    temp_file = Path(str(path_obj) + ".tmp")
    with open(temp_file, "w", encoding="utf-8") as file_handle:
        json.dump(payload, file_handle, ensure_ascii=False, indent=2)
    temp_file.replace(path_obj)


def load_scan_cache():
    with _state_file_lock:
        return load_json_file(CACHE_FILE)


def save_scan_cache(cache):
    with _state_file_lock:
        save_json_file(CACHE_FILE, cache)


def load_failed_queue():
    with _state_file_lock:
        return load_json_file(FAILED_FILE)


def save_failed_queue(queue):
    with _state_file_lock:
        save_json_file(FAILED_FILE, queue)


def failed_queue_key(file_path):
    """failed_queue anahtarları HER ZAMAN resolve edilmiş yol olmalı.
    Yükleme çağrıları ham yol (str(pdf)) gönderiyordu, tarama ise resolve edilmiş
    yolla arıyordu → başarısız dosyalar 5dk sonra HİÇ tekrar denenmiyordu."""
    try:
        return str(Path(file_path).resolve())
    except Exception:
        return str(file_path)


def mark_failed_file(file_path, branch_id, reason):
    key = failed_queue_key(file_path)
    with _state_file_lock:
        queue = load_failed_queue()
        now = int(time.time())
        existing = queue.get(key, {})
        queue[key] = {
            "branch_id": branch_id,
            "reason": reason,
            "retry_count": int(existing.get("retry_count", 0)) + 1,
            "last_failed_at": now,
        }
        save_failed_queue(queue)


def clear_failed_file(file_path):
    key = failed_queue_key(file_path)
    with _state_file_lock:
        queue = load_failed_queue()
        removed = False
        for candidate in (key, str(file_path)):
            if candidate in queue:
                del queue[candidate]
                removed = True
        if removed:
            save_failed_queue(queue)


def warm_up_push_endpoints():
    """Yükleme fonksiyonlarını GERÇEKTEN ısındırır — token'lı boş bir POST atar.
    Böylece fonksiyon sadece uyanmakla kalmaz, veritabanı/yetki bağlantısını da
    kurar (ilk gerçek dosya isteği 500/502 yaşamasın). Beklenen yanıt 400
    'Eksik parametreler' — bu, tüm hattın hazır olduğunu gösterir."""
    for url in (PUSH_URL, PUSH_FALLBACK_URL):
        try:
            requests.post(
                url,
                json={},
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=90,
            )
        except Exception:
            pass


def throttle_upload_request():
    global _last_request_at
    with _request_lock:
        # Bulk upload modunda throttle'ı tamamen kapat — paralel worker'lar serbest çalışsın
        gap = 0 if _bulk_upload_mode else REQUEST_GAP_SECONDS
        now = time.monotonic()
        wait_seconds = gap - (now - _last_request_at)
        if wait_seconds > 0:
            time.sleep(wait_seconds)
        _last_request_at = time.monotonic()


def wait_for_file_ready(file_path, max_wait=20):
    last_signature = None
    stable_count = 0
    start = time.time()

    while time.time() - start < max_wait:
        try:
            if not os.path.exists(file_path):
                return False

            stats = os.stat(file_path)
            current_signature = (stats.st_size, int(stats.st_mtime * 1000))

            if stats.st_size > 0 and current_signature == last_signature:
                stable_count += 1
                if stable_count >= 6:
                    return True
            else:
                stable_count = 0

            last_signature = current_signature
            time.sleep(0.75)
        except Exception:
            return False

    return False


def check_yandex_disk_status(watched_folders):
    """
    Yandex Disk'in çalışıp çalışmadığını ve senkronize olduğunu teyit et.
    İzlenen klasörlerden herhangi biri Yandex Disk altındaysa kontrol yapılır.
    Sonuçları bir dict olarak döner (sunucuya heartbeat ile gönderilir).
    """
    print("\\n" + "=" * 60, flush=True)
    print("YANDEX DISK DURUM KONTROLÜ", flush=True)
    print("=" * 60, flush=True)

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

    yandex_paths = []
    for folder in watched_folders:
        folder_lower = str(folder).lower()
        if 'yandex' in folder_lower or 'yandexdisk' in folder_lower:
            yandex_paths.append(folder)

    if not yandex_paths:
        print("[INFO] İzlenen klasörler Yandex Disk altında değil, kontrol atlanıyor", flush=True)
        result_status["message"] = "Yandex Disk klasörü tespit edilmedi"
        return result_status

    result_status["checked"] = True
    result_status["yandex_folders_total"] = len(yandex_paths)
    print(f"[INFO] {len(yandex_paths)} Yandex Disk klasörü tespit edildi", flush=True)

    # 1) Yandex Disk işleminin (process) çalışıp çalışmadığını kontrol et
    process_running = False
    try:
        import subprocess
        if sys.platform == 'win32':
            # Görev Yöneticisi'nde "Yandex Disk" olarak görünür (executable: YandexDisk.exe, YandexDisk2.exe, vb.)
            # En güvenilir yöntem: PowerShell Get-Process — hem process name hem de window title eşleşmesi yapar
            try:
                ps_cmd = (
                    "Get-Process | Where-Object { "
                    "$_.ProcessName -like '*yandex*' -or "
                    "$_.ProcessName -like '*yadisk*' -or "
                    "$_.MainWindowTitle -like '*Yandex*Disk*' -or "
                    "$_.Description -like '*Yandex*Disk*' "
                    "} | Select-Object -First 1 ProcessName"
                )
                ps_result = subprocess.run(
                    ['powershell', '-NoProfile', '-Command', ps_cmd],
                    capture_output=True, timeout=15
                )
                ps_text = (ps_result.stdout or b'').decode('utf-8', errors='ignore').strip()
                if ps_text and 'processname' in ps_text.lower():
                    # Header satırlarından sonra veri varsa eşleşme bulundu demektir
                    lines = [l.strip() for l in ps_text.split('\\n') if l.strip() and not l.strip().startswith('-') and l.strip().lower() != 'processname']
                    if lines:
                        process_running = True
                        print(f"[OK] Yandex Disk işlemi çalışıyor: {lines[0]}", flush=True)
            except Exception as ps_err:
                print(f"[WARN] PowerShell process kontrolü hata: {ps_err}", flush=True)

            # Fallback: tasklist /v ile pencere başlıklarını da tara
            if not process_running:
                try:
                    result = subprocess.run(
                        ['tasklist', '/v', '/fo', 'csv'],
                        capture_output=True, timeout=15
                    )
                    raw_output = result.stdout or b''
                    output_lower = raw_output.decode('utf-8', errors='ignore').lower()
                    # "yandex disk" (boşluklu, pencere başlığı), "yandexdisk", "yadisk" hepsini yakala
                    yandex_keywords = ['yandex disk', 'yandexdisk', 'yadisk', 'yandex.disk']
                    if any(k in output_lower for k in yandex_keywords):
                        process_running = True
                        print("[OK] Yandex Disk işlemi tespit edildi (tasklist /v)", flush=True)
                    else:
                        print("[INFO] Yandex Disk process'i tespit edilemedi (UWP/yeni sürüm olabilir)", flush=True)
                except Exception as tl_err:
                    print(f"[WARN] tasklist kontrolü hata: {tl_err}", flush=True)
        else:
            result = subprocess.run(['pgrep', '-fi', 'yandex'], capture_output=True, text=True, timeout=5)
            if result.stdout.strip():
                process_running = True
                print("[OK] Yandex Disk işlemi çalışıyor", flush=True)
            else:
                print("[UYARI] Yandex Disk işlemi bulunamadı", flush=True)
    except Exception as e:
        print(f"[WARN] Process kontrolü yapılamadı: {e}", flush=True)
    result_status["process_running"] = process_running

    # 2) Yandex Disk durum dosyasını ve sync durumunu kontrol et (Windows)
    sync_status = "unknown"
    last_sync_text = ""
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
                        print(f"[OK] Yandex Disk durum dosyası güncel ({age_minutes:.1f} dakika önce)", flush=True)
                    else:
                        print(f"[UYARI] Yandex Disk durum dosyası {age_minutes:.0f} dakikadır güncellenmemiş!", flush=True)

                    # status.dat içeriğini okuyup sync durumunu çıkar
                    try:
                        with open(status_file, 'rb') as fh:
                            raw = fh.read()
                        text = raw.decode('utf-8', errors='ignore')
                        lower = text.lower()
                        # Yandex Disk status.dat içinde "Synchronization core status: idle/busy/index/paused/error" benzeri ifadeler bulunur
                        match = re.search(r'(?:synchronization\\s*core\\s*status|status)\\s*[:=]\\s*([a-z_]+)', lower)
                        if match:
                            raw_state = match.group(1).strip()
                            last_sync_text = raw_state
                            if 'idle' in raw_state or 'synchronized' in raw_state:
                                sync_status = 'idle'
                            elif 'pause' in raw_state:
                                sync_status = 'paused'
                            elif 'index' in raw_state:
                                sync_status = 'index'
                            elif 'busy' in raw_state or 'sync' in raw_state:
                                sync_status = 'busy'
                            elif 'error' in raw_state or 'fail' in raw_state:
                                sync_status = 'error'
                            else:
                                sync_status = raw_state
                            print(f"[OK] Yandex Disk sync durumu: {sync_status} ({raw_state})", flush=True)
                        else:
                            # Tüm dosyayı tarayıp anahtar kelimeleri ara
                            if 'idle' in lower:
                                sync_status = 'idle'
                                last_sync_text = 'idle'
                                print("[OK] Yandex Disk durumu: idle (eşitlendi)", flush=True)
                            elif 'paused' in lower:
                                sync_status = 'paused'
                                last_sync_text = 'paused'
                            elif 'busy' in lower or 'syncing' in lower:
                                sync_status = 'busy'
                                last_sync_text = 'busy'
                    except Exception as parse_err:
                        print(f"[WARN] status.dat parse edilemedi: {parse_err}", flush=True)
                    break
            else:
                print("[INFO] Yandex Disk durum dosyası bulunamadı", flush=True)
    except Exception as e:
        print(f"[WARN] Durum dosyası kontrolü yapılamadı: {e}", flush=True)
    result_status["sync_status"] = sync_status
    result_status["last_sync_text"] = last_sync_text

    # 3) İzlenen Yandex klasörlerinin gerçekten okunabilir ve dolu olduğunu kontrol et
    accessible_count = 0
    empty_count = 0
    for folder in yandex_paths:
        try:
            if not os.path.exists(folder):
                print(f"[HATA] Klasör erişilemez: {folder}", flush=True)
                continue
            entries = os.listdir(folder)
            if not entries:
                print(f"[UYARI] Klasör BOŞ — Yandex Disk senkronize değil olabilir: {folder}", flush=True)
                empty_count += 1
            else:
                accessible_count += 1
                print(f"[OK] {folder} → {len(entries)} öğe görünüyor", flush=True)
        except PermissionError:
            print(f"[HATA] Klasöre erişim izni yok: {folder}", flush=True)
        except Exception as e:
            print(f"[HATA] {folder}: {e}", flush=True)

    result_status["yandex_folders_accessible"] = accessible_count
    result_status["yandex_folders_empty"] = empty_count

    if empty_count == len(yandex_paths):
        result_status["overall_ok"] = False
        result_status["message"] = f"Tüm {len(yandex_paths)} Yandex klasörü boş - senkronizasyon sorunu olabilir"
        print("\\n[KRİTİK] Tüm Yandex Disk klasörleri boş görünüyor!", flush=True)
        print("         Yandex Disk uygulamasının çalıştığından ve senkronize olduğundan emin olun.", flush=True)
        print("[INFO] Watcher kapanmayacak — Yandex hazır olana kadar bekleyecek.", flush=True)
        return result_status

    # Esas sağlık göstergesi: klasörler erişilebilir ve dolu + status.dat güncel
    # Process tespit edilemese bile klasörler doluysa Yandex çalışıyor demektir (UWP sürümleri vb.)
    if empty_count > 0:
        result_status["overall_ok"] = False
        result_status["message"] = f"{empty_count}/{len(yandex_paths)} Yandex klasörü boş"
    else:
        msg = f"{accessible_count}/{len(yandex_paths)} Yandex klasörü erişilebilir ve dolu"
        if sync_status == 'idle':
            msg += " • Yandex eşitlendi ✓"
        elif sync_status in ('busy', 'index'):
            msg += f" • Yandex eşitleniyor ({sync_status})"
            result_status["overall_ok"] = False
        elif sync_status == 'paused':
            msg += " • Yandex duraklatıldı"
            result_status["overall_ok"] = False
        elif sync_status == 'error':
            msg += " • Yandex senkronizasyon hatası"
            result_status["overall_ok"] = False
        result_status["message"] = msg

    # Process hiç çalışmıyorsa ve sync durumu da idle değilse — Yandex yok say
    if not process_running and sync_status not in ('idle',):
        # Sadece klasörler erişilebilir VE dolu ise idle kabul et (eski davranış)
        if accessible_count == 0 or empty_count > 0:
            result_status["overall_ok"] = False
            result_status["message"] = (result_status["message"] or "") + " • Yandex process çalışmıyor"

    print(f"\\n[ÖZET] {result_status['message']}", flush=True)
    print("=" * 60, flush=True)
    return result_status


def send_heartbeat(watcher_id, watched_folders_count, yandex_status):
    try:
        requests.post(
            HEARTBEAT_URL,
            json={
                "watcher_id": watcher_id,
                "version": WATCHER_VERSION,
                "watched_folders": watched_folders_count,
                "yandex_status": yandex_status,
            },
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=30,
        )
    except Exception as err:
        print(f"[WARN] Heartbeat gönderilemedi: {err}", flush=True)


def run_heartbeat_loop(watcher_id, watched_folders, stop_event):
    """Periyodik olarak Yandex durumunu kontrol edip heartbeat gönderir."""
    while not stop_event.is_set():
        try:
            send_heartbeat(watcher_id, len(watched_folders), None)
            # Warm-up kaldırıldı: her 5 dakikada 2 endpoint = ~576 kredi/gün israf.
            # Yükleme fonksiyonları zaten scan_and_sync sırasında (dosya varsa) ısınıyor.
        except Exception as err:
            print(f"[WARN] Heartbeat döngüsü hatası: {err}", flush=True)
        if stop_event.wait(HEARTBEAT_INTERVAL_SECONDS):
            break


def check_for_update():
    """Sunucudaki yeni watcher sürümünü atomik olarak indirir ve işlemi yeniden başlatır."""
    try:
        response = requests.get(
            WATCHER_UPDATE_URL,
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=60,
        )
        if response.status_code == 404:
            return False
        response.raise_for_status()
        latest_version = response.headers.get("X-Watcher-Version", "").strip()
        if not latest_version or latest_version == WATCHER_VERSION:
            return False

        script_content = response.text
        if not script_content.startswith("#!/usr/bin/env python3"):
            print("[UPDATE] Geçersiz güncelleme içeriği alındı; güncelleme iptal edildi.", flush=True)
            return False

        current_path = Path(__file__).resolve()
        update_path = current_path.with_suffix(".py.new")
        with open(update_path, "w", encoding="utf-8", newline="\\n") as update_file:
            update_file.write(script_content)
        # Dosyayı çalıştırmadan önce sözdizimini doğrula. Eksik veya bozuk güncelleme
        # mevcut watcher dosyasının üzerine asla yazılmaz.
        py_compile.compile(str(update_path), doraise=True)
        os.replace(update_path, current_path)
        print(f"[UPDATE] Watcher güncellendi: {WATCHER_VERSION} → {latest_version}", flush=True)
        print("[UPDATE] Yeni sürümü etkinleştirmek için watcher kendini yeniden başlatıyor...", flush=True)
        try:
            # Çalışan process'i yeni sürümle değiştir. Aynı komut satırıyla (aynı .bat/loop
            # içinde) yeniden başlar; böylece kullanıcı hiçbir şey yapmadan güncel sürüme geçilir.
            sys.stdout.flush()
            os.execv(sys.executable, [sys.executable, str(current_path)])
        except Exception as restart_err:
            # execv başarısız olursa (nadir) eski davranışa dön: dosya güncel,
            # bir sonraki başlangıçta etkinleşir.
            print(f"[UPDATE] Otomatik yeniden başlatma yapılamadı ({restart_err}); güncel sürüm bir sonraki başlangıçta çalışacak.", flush=True)
        return True
    except Exception as error:
        print(f"[UPDATE] Güncelleme kontrolü başarısız: {error}", flush=True)
    return False


def load_config():
    try:
        print("[INFO] Sunucudan yapılandırma indiriliyor...", flush=True)
        response = requests.get(
            CONFIG["config_url"],
            params={"agent_token": CONFIG["agent_token"]},
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=45,
        )

        if response.status_code == 200:
            config_data = response.json()
            print(f"[OK] {len(config_data.get('branches', []))} şube bulundu", flush=True)
            return config_data

        print(f"[ERROR] Yapılandırma indirilemedi: {response.status_code}", flush=True)
        print(response.text[:200], flush=True)
        return None
    except Exception as error:
        print(f"[ERROR] Yapılandırma indirme hatası: {error}", flush=True)
        return None


def get_existing_file_names(file_names, branch_id=None):
    if not file_names:
        return set()

    # Sunucuya HAM dosya adlarını gönder — sunucu (getExistingFileNames) artık
    # reportDiskFiles ile aynı agresif norm_match_name ile eşleştiriyor. Yanıt da
    # norm_match_name ile saklanır. Böylece prefix/boşluk/tire farkları eşleşmeyi bozmaz.
    #
    # ÖNEMLİ: branch_id verilirse sunucu SADECE o şubenin kayıtlarını çeker.
    # branch_id verilmezse sunucu 21 şubenin TÜM kayıtlarını yükler → 502/timeout ve
    # 0 eşleşme. Bu yüzden çağıranlar dosyaları şube bazlı gruplayıp branch_id ile çağırır.
    normalized_names = list(set(str(n).strip() for n in file_names if n))
    existing = set()
    # Tek şubenin kayıtları çekildiği için batch'i küçük tutmaya gerek yok
    batch_size = 1500

    try:
        for index in range(0, len(normalized_names), batch_size):
            batch = normalized_names[index:index + batch_size]
            attempt = 0
            max_retries = 6  # 502/503 için daha fazla deneme
            batch_success = False
            current_batch_size = len(batch)

            while attempt < max_retries and not batch_success:
                try:
                    payload = {"file_names": batch}
                    if branch_id:
                        payload["branch_id"] = branch_id
                    response = requests.post(
                        GET_EXISTING_FILES_URL,
                        json=payload,
                        headers={"X-Watcher-Token": CONFIG["agent_token"]},
                        timeout=60,
                    )

                    if response.status_code == 200:
                        data = response.json()
                        # Yanıtı agresif norm_match_name ile sakla (sunucu ile aynı eşleştirme)
                        for name in data.get("existing_file_names", []):
                            existing.add(norm_match_name(name))
                        batch_success = True
                    elif response.status_code in [429, 500, 502, 503, 504]:
                        attempt += 1
                        # 502/503/504 (gateway hataları) için: batch'i ikiye böl ve daha uzun bekle
                        if response.status_code in [502, 503, 504] and current_batch_size > 25 and attempt >= 2:
                            half = current_batch_size // 2
                            print(f"[RETRY] {response.status_code} ısrar ediyor, batch ikiye bölünüyor ({current_batch_size} → {half})...", flush=True)
                            sub_a = batch[:half]
                            sub_b = batch[half:]
                            # Recursive: küçük batch'lerle tekrar dene
                            existing.update(get_existing_file_names(sub_a, branch_id))
                            existing.update(get_existing_file_names(sub_b, branch_id))
                            batch_success = True
                            continue
                        if attempt < max_retries:
                            # Exponential backoff with jitter, max 30s
                            wait_time = min(2 ** attempt + (attempt * 0.5), 30)
                            print(f"[RETRY] Batch kontrol hatası ({response.status_code}), {wait_time:.0f}s sonra yeniden deneniyor... ({attempt}/{max_retries})", flush=True)
                            time.sleep(wait_time)
                        else:
                            print(f"[WARN] Batch kontrol başarısız ({response.status_code}) {max_retries} denemeden sonra, atlanıyor", flush=True)
                            batch_success = True
                    else:
                        print(f"[WARN] Batch kontrol başarısız: {response.status_code}", flush=True)
                        batch_success = True
                except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as net_error:
                    attempt += 1
                    if attempt < max_retries:
                        wait_time = min(2 ** attempt + (attempt * 0.5), 30)
                        print(f"[WARN] Ağ hatası (deneme {attempt}/{max_retries}): {net_error}, {wait_time:.0f}s sonra yeniden deneniyor...", flush=True)
                        time.sleep(wait_time)
                    else:
                        print(f"[WARN] Batch kontrol ağ hatası, atlanıyor: {net_error}", flush=True)
                        batch_success = True
                except Exception as batch_error:
                    attempt += 1
                    if attempt < max_retries:
                        wait_time = min(2 ** attempt, 30)
                        print(f"[WARN] Batch hatası (deneme {attempt}/{max_retries}): {batch_error}, {wait_time:.0f}s sonra yeniden deneniyor...", flush=True)
                        time.sleep(wait_time)
                    else:
                        print(f"[WARN] Batch kontrol başarısız, atlanıyor: {batch_error}", flush=True)
                        batch_success = True

        return existing
    except Exception as error:
        print(f"[WARN] Dosya kontrol hatası: {error}", flush=True)
        return existing


def resolve_branch_for_path(pdf_path, folder_branch_map):
    """Bir PDF yolunun hangi şubeye ait olduğunu üst klasörlerine bakarak bulur."""
    for parent in [pdf_path.parent, *pdf_path.parents]:
        parent_key = normalize_path(str(parent))
        if parent_key in folder_branch_map:
            return folder_branch_map[parent_key]
    return None


def check_existing_grouped_by_branch(name_branch_pairs):
    """Dosyaları şube bazlı gruplayıp sunucuyu HER ŞUBE İÇİN AYRI sorgular.
    name_branch_pairs: [(upload_name, branch_id), ...]
    Sunucu branch_id ile çağrılınca sadece o şubenin kayıtlarını çeker → hızlı,
    502'ye girmez ve doğru eşleşme döner. Şubesi bilinmeyen dosyalar branch_id'siz
    (tüm DB) sorgulanır ama bu grup genelde küçüktür.
    Dönen: norm_match_name'lerin set'i."""
    groups = {}
    for upload_name, branch_id in name_branch_pairs:
        groups.setdefault(branch_id or "", []).append(upload_name)

    existing = set()
    for branch_id, names in groups.items():
        result = get_existing_file_names(names, branch_id=branch_id or None)
        existing.update(result)
    return existing


def log_file_change(event_type, file_name, folder_path=None, branch_id=None, branch_name=None, old_file_name=None):
    try:
        requests.post(
            LOG_CHANGE_URL,
            json={
                "event_type": event_type,
                "file_name": file_name,
                "old_file_name": old_file_name,
                "folder_path": folder_path,
                "branch_id": branch_id,
                "branch_name": branch_name,
            },
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=15,
        )
    except Exception as err:
        print(f"[WARN] Log kaydı gönderilemedi: {err}", flush=True)


def create_policy_record(upload_data):
    """pushPdfV10 upload-only döndüğü için kayıt oluşturmayı ayrı çağrıda yap.
    Erez önerisi: upload + create aynı istekte olunca yürütme süresi sınırını aşıyor.
    Bu fonksiyon file_url + metadata alır, createPolicyRecord endpoint'ine gönderir."""
    try:
        payload = {
            "file_url": upload_data.get("file_url"),
            "branch_id": upload_data.get("branch_id"),
            "branch_name": upload_data.get("branch_name", ""),
            "file_name": upload_data.get("file_name", ""),
            "folder_path": upload_data.get("folder_path", ""),
            "uploaded_by": upload_data.get("uploaded_by", "watcher-agent"),
        }
        # OCR metni ARTIK GÖNDERİLMİYOR: sunucu bu metni kaydetmiyor ve alan boyut
        # limitini aştığı için createPolicyRecord 500 hatası veriyordu
        # ("Field 'extracted_data._ocr_text' exceeds the maximum allowed size").
        # Metin gerekirse sunucu PDF'ten kendisi çıkarıyor.
        # Regex ile çıkarılmış alanlar gönderilir (LLM çağrısını önler).
        extracted_data = upload_data.get("extracted_data")
        if extracted_data:
            payload["extracted_data"] = {
                k: v for k, v in extracted_data.items() if not str(k).startswith("_ocr")
            }
        resp = requests.post(
            CREATE_URL,
            json=payload,
            headers={"X-Watcher-Token": CONFIG["agent_token"]},
            timeout=60,
        )
        if resp.status_code == 200:
            data = resp.json()
            if data.get("record_id") or data.get("success"):
                return True
        print(f"[WARN] createPolicyRecord {resp.status_code}: {resp.text[:200]}", flush=True)
        return False
    except Exception as err:
        print(f"[WARN] createPolicyRecord hatası: {err}", flush=True)
        return False


# Arka plan thread havuzu: createPolicyRecord'u bloklamadan gönder.
# Böylece upload biter bitmez sonraki dosya hemen başlar.
from concurrent.futures import ThreadPoolExecutor, as_completed
_create_record_pool = ThreadPoolExecutor(max_workers=3)
_cache_lock = threading.Lock()


def create_policy_record_async(upload_data, file_path, branch_id, upload_name, branch_label, folder_label):
    """createPolicyRecord'u arka planda gönder. Ana upload döngüsünü bloklamaz.
    Başarısız olursa failed_queue'a eklenir, sonraki taramada tekrar denenir."""
    def _bg():
        try:
            if create_policy_record(upload_data):
                clear_failed_file(file_path)
            else:
                mark_failed_file(file_path, branch_id, "create_failed")
        except Exception:
            mark_failed_file(file_path, branch_id, "create_failed")
    _create_record_pool.submit(_bg)


def upload_pdf_file(file_path, branch_id, branch_name="", _timeout_retry_count=0, seq=None):
    try:
        if os.path.getsize(file_path) == 0:
            # Bulut sürücüler (Yandex/Google Drive) dosyayı önce 0 byte olarak oluşturup
            # içeriği sonra indiriyor. Hemen vazgeçmek yerine dosyanın hazır olmasını bekle.
            wait_for_file_ready(file_path, max_wait=30)
            try:
                still_empty = os.path.getsize(file_path) == 0
            except OSError:
                still_empty = True
            if still_empty:
                with _print_lock:
                    print(f"{BLUE}[⏭] Boş dosya, içerik henüz inmemiş (bekleniyor): {os.path.basename(file_path)}{RESET}", flush=True)
                mark_failed_file(file_path, branch_id, "empty_file")
                return None

        upload_name = to_upper_pdf_name(file_path)
        folder = str(Path(file_path).parent)
        folder_display = os.path.basename(folder) or folder
        # seq verilmişse sabit sıra numarası kullan (paralel worker'larda numara tekrarını önler)
        if seq is not None:
            current_index, total_count = seq, _upload_progress.get("total", 0)
        elif _timeout_retry_count == 0:
            current_index, total_count = increment_upload_progress()
        else:
            current_index, total_count = _upload_progress.get("current", 0), _upload_progress.get("total", 0)
        progress_label = f" [{total_count}-{current_index}]" if total_count > 0 else ""
        branch_label = f" [{branch_name}]" if branch_name else ""
        folder_label = f" 📁 {folder_display}"
        with _print_lock:
            print(f"{YELLOW}[⏳]{progress_label} {upload_name}{branch_label}{folder_label}{RESET}", end='\\r', flush=True)

        # 502/503/504 durumunda kısa retry — uzun bekleme toplu yüklemeyi durduruyor.
        _upload_t0 = time.time()
        endpoints = [PUSH_URL, PUSH_FALLBACK_URL]
        gateway_backoffs = [2, 5]
        response = None
        _retry_count = 0
        for gw_attempt in range(3):
            target_url = endpoints[gw_attempt % 2]
            with open(file_path, "rb") as file_handle:
                throttle_upload_request()
                response = requests.post(
                    target_url,
                    data={"branch_id": branch_id, "folder_path": folder},
                    files={"file": (upload_name, file_handle, "application/pdf")},
                    headers={"X-Watcher-Token": CONFIG["agent_token"]},
                    timeout=(10, 60),
                )
            if response.status_code not in (500, 502, 503, 504):
                break
            _retry_count += 1
            if gw_attempt < len(gateway_backoffs):
                wait_s = gateway_backoffs[gw_attempt]
                with _print_lock:
                    print(f"\\r{YELLOW}[⏳]{progress_label} {upload_name} → {response.status_code}, {wait_s}s retry...{RESET}", end='\\r', flush=True)
                time.sleep(wait_s)
        _upload_elapsed = time.time() - _upload_t0

        if response.status_code == 200:
            upload_data = response.json()
            # pushPdfV10 upload-only: file_url döndürür, create ayrı çağrıda.
            # Eski pushPdfV7 formatı (record_id direkt) ile geri uyumlu.
            _speed_tag = f" ({_upload_elapsed:.1f}s)" + (f" retry:{_retry_count}" if _retry_count else "")
            record_upload_timing(_upload_elapsed, _retry_count)
            if upload_data.get("record_id"):
                with _print_lock:
                    print(f"\\r{GREEN}[✓]{progress_label} {upload_name}{branch_label}{folder_label} ✓{_speed_tag}{RESET}", flush=True)
                clear_failed_file(file_path)
                return True
            # Duplicate skip: pushPdfV10 dosyayı zaten mevcut buldu, atla.
            if upload_data.get("skipped"):
                with _print_lock:
                    print(f"\\r{BLUE}[⏭]{progress_label} {upload_name}{branch_label} zaten mevcut{_speed_tag}{RESET}", flush=True)
                clear_failed_file(file_path)
                return True
            # Yeni split format: file_url var, create ayrı çağrılacak.
            if not upload_data.get("file_url"):
                with _print_lock:
                    print(f"\\r{RED}[✗]{progress_label} {upload_name} file_url alınamadı{RESET}", flush=True)
                mark_failed_file(file_path, branch_id, "no_file_url")
                return False
            # OCR metnini çıkar + regex ile alanları ayrıştır (kredisiz)
            try:
                ocr_text = extract_pdf_text_with_ocr(file_path)
                if ocr_text:
                    upload_data["ocr_text"] = ocr_text
                    # Regex ile alanları çıkar — LLM çağrısı olmadan kredisiz
                    extracted = extract_fields_with_regex(ocr_text, upload_name)
                    if extracted:
                        upload_data["extracted_data"] = extracted
                        _field_count = len([k for k in extracted if extracted[k] is not None])
                        with _print_lock:
                            print(f"{GREEN}[REGEX] {upload_name} → {_field_count} alan çıkarıldı{RESET}", flush=True)
            except Exception as ocr_err:
                with _print_lock:
                    print(f"{YELLOW}[OCR] {upload_name} OCR hatası (atlanıyor): {ocr_err}{RESET}", flush=True)

            # Create adımı — arka planda gönder, ana döngüyü bloklama
            create_policy_record_async(upload_data, file_path, branch_id, upload_name, branch_label, folder_label)
            with _print_lock:
                print(f"\\r{GREEN}[✓]{progress_label} {upload_name}{branch_label}{folder_label} ✓{_speed_tag}{RESET}", flush=True)
            return True

        with _print_lock:
            print(f"\\r{RED}[✗]{progress_label} {upload_name} HTTP {response.status_code}{RESET}", flush=True)
            print(response.text[:200], flush=True)
        mark_failed_file(file_path, branch_id, f"http_{response.status_code}")
        return False
    except (requests.exceptions.Timeout, requests.exceptions.ReadTimeout) as timeout_err:
        # Zaman aşımı: geçici ağ/gateway asması olabilir — 3 kez hemen tekrar dene.
        # 3 denemede de timeout olursa failed_queue'a at, 5 dk sonra tekrar dene.
        if _timeout_retry_count < 3:
            with _print_lock:
                print(f"\\r{YELLOW}[⏱]{progress_label} {upload_name} timeout — tekrar ({_timeout_retry_count + 1}/3)...{RESET}", end='\\r', flush=True)
            time.sleep(2)
            return upload_pdf_file(file_path, branch_id, branch_name, _timeout_retry_count=_timeout_retry_count + 1, seq=seq)
        with _print_lock:
            print(f"\\r{YELLOW}[⏱]{progress_label} {upload_name} timeout (3x denendi, 5dk sonra tekrar){RESET}", flush=True)
        mark_failed_file(file_path, branch_id, "timeout")
        return False
    except Exception as error:
        with _print_lock:
            print(f"\\r{RED}[✗] {os.path.basename(file_path)} hata: {error}{RESET}", flush=True)
        mark_failed_file(file_path, branch_id, str(error))
        return False


DEBOUNCE_SECONDS = 120  # Dosya oluşturulduktan sonra yükleme öncesi bekleme süresi (2 dakika)
RENAME_DEBOUNCE_SECONDS = 30  # Rename sonrası bekleme süresi (düzeltme olabilir)

# Bulk upload modu: bekleyen dosya varsa event handler debounce'unu kapat.
# Tarama bittiğinde (pending = 0) otomatik tekrar açılır.
_bulk_upload_mode = False


def _get_debounce_seconds():
    """Bulk upload sırasında debounce'u devre dışı bırak, normalde 120sn."""
    return 0 if _bulk_upload_mode else DEBOUNCE_SECONDS


_watcher_ready_at = None  # Initial scan tamamlandıktan sonra event handler'lar aktif olur

class PDFEventHandler(FileSystemEventHandler):
    def __init__(self, branch_id, branch_name=""):
        self.branch_id = branch_id
        self.branch_name = branch_name
        self.processing = set()
        self.last_processed_signature = {}
        self._debounce_timers = {}  # path -> threading.Timer
        self._debounce_lock = threading.Lock()

    def _is_ready(self):
        """Initial scan bitmeden gelen event'leri yok say."""
        return _watcher_ready_at is not None and time.time() >= _watcher_ready_at

    def _cancel_debounce(self, file_path):
        """Bekleyen debounce timer'ı iptal et."""
        resolved = str(Path(file_path).resolve())
        with self._debounce_lock:
            timer = self._debounce_timers.pop(resolved, None)
            if timer:
                timer.cancel()
                print(f"[DEBOUNCE] İptal edildi: {os.path.basename(file_path)} (isim değişikliği bekleniyor)", flush=True)
                return True
        return False

    def _schedule_upload(self, file_path, delay=None, reason="isim değişikliği olabilir"):
        """Dosya yüklemesini belirtilen süre sonra planla. İsim değişirse iptal olur."""
        wait_seconds = delay if delay is not None else _get_debounce_seconds()
        resolved = str(Path(file_path).resolve())
        with self._debounce_lock:
            # Mevcut timer varsa iptal et (tekrar tetiklenmiş olabilir)
            old_timer = self._debounce_timers.pop(resolved, None)
            if old_timer:
                old_timer.cancel()

            def do_upload():
                with self._debounce_lock:
                    self._debounce_timers.pop(resolved, None)
                # Dosya hâlâ aynı yolda mı kontrol et (rename olmadıysa)
                if os.path.exists(resolved):
                    print(f"[DEBOUNCE] Bekleme sona erdi, yükleniyor: {os.path.basename(file_path)}", flush=True)
                    self.process_file(file_path)
                else:
                    print(f"[DEBOUNCE] Dosya artık mevcut değil (rename/silme): {os.path.basename(file_path)}", flush=True)

            timer = threading.Timer(wait_seconds, do_upload)
            timer.daemon = True
            self._debounce_timers[resolved] = timer
            timer.start()
            _folder = os.path.basename(str(Path(file_path).parent)) or ""
            _bp = " | ".join([p for p in [self.branch_name, _folder] if p])
            _bp = f"[{_bp}] " if _bp else ""
            print(f"[DEBOUNCE] {wait_seconds}s bekleniyor: {_bp}{os.path.basename(file_path)} ({reason})", flush=True)

    def process_file(self, file_path):
        normalized_file_path = str(Path(file_path).resolve())
        if normalized_file_path in self.processing:
            return

        self.processing.add(normalized_file_path)
        try:
            if not wait_for_file_ready(normalized_file_path):
                print(f"[WARN] Dosya hazır olmadı: {os.path.basename(normalized_file_path)}", flush=True)
                mark_failed_file(normalized_file_path, self.branch_id, "file_not_ready")
                return

            current_signature = get_file_signature(normalized_file_path)
            if self.last_processed_signature.get(normalized_file_path) == current_signature:
                return

            # CACHE KONTROLÜ: Dosya zaten cache'de aynı imza ile varsa yüklemeye gerek yok
            # Bu, watcher başlangıcında modified event'lerinin gereksiz yüklemeye yol açmasını önler
            scan_cache = load_scan_cache()
            if scan_cache.get(normalized_file_path) == current_signature:
                print(f"[SKIP] Cache'de mevcut, yükleme atlandı: {os.path.basename(normalized_file_path)}", flush=True)
                self.last_processed_signature[normalized_file_path] = current_signature
                return

            if upload_pdf_file(normalized_file_path, self.branch_id, self.branch_name):
                self.last_processed_signature[normalized_file_path] = current_signature
                # Yükleme başarılı, cache'e ekle (oku-değiştir-yaz tek kilit altında)
                with _state_file_lock:
                    scan_cache = load_scan_cache()
                    scan_cache[normalized_file_path] = current_signature
                    save_scan_cache(scan_cache)
        finally:
            self.processing.discard(normalized_file_path)

    def _is_already_synced(self, file_path):
        """Dosya cache'de aynı imzayla varsa True döner — sahte/duplicate event'leri filtrelemek için."""
        try:
            resolved = str(Path(file_path).resolve())
            if not os.path.exists(resolved):
                return False
            current_sig = get_file_signature(resolved)
            cache = load_scan_cache()
            return cache.get(resolved) == current_sig
        except Exception:
            return False

    def on_created(self, event):
        if event.is_directory or not event.src_path.lower().endswith(".pdf"):
            return
        if not self._is_ready():
            return
        if self._is_already_synced(event.src_path):
            # Yandex.Disk gibi cloud sync araçları başlangıçta tüm dosyaları "yeni" olarak gösterir
            return
        log_file_change("created", to_upper_pdf_name(event.src_path), folder_path=str(Path(event.src_path).parent), branch_id=self.branch_id, branch_name=self.branch_name)
        # Hemen yükleme — debounce ile bekle (isim değişikliği olabilir)
        self._schedule_upload(event.src_path)

    def on_modified(self, event):
        if event.is_directory or not event.src_path.lower().endswith(".pdf"):
            return
        if not self._is_ready():
            return
        if self._is_already_synced(event.src_path):
            # Cache'de aynı imzayla mevcut — sahte modify event'i (cloud sync, antivirus tarama vb.)
            return
        # modified olayında da debounce uygula — bazı programlar dosyayı önce boş oluşturup
        # sonra yazdığı için on_created yerine on_modified tetiklenebilir
        resolved = str(Path(event.src_path).resolve())
        with self._debounce_lock:
            if resolved in self._debounce_timers:
                # Debounce zaten bekliyor (created veya önceki modified'dan), atla
                return
        # Henüz debounce yoksa başlat
        self._schedule_upload(event.src_path)

    def on_moved(self, event):
        if event.is_directory:
            return
        if not self._is_ready():
            return
        src_is_pdf = event.src_path.lower().endswith(".pdf")
        dest_is_pdf = event.dest_path.lower().endswith(".pdf")

        # KLASÖR TAŞINMASI: Dosya adı aynı, sadece klasör değişti → kaydı koru.
        # Klasör adı değişince watchdog her dosya için on_moved tetikler; normalde
        # eski kaydı silip yenisini yükler. Ama dosya adı aynıysa bu tüm poliçeleri
        # gereksiz silip yeniden yükler. Bunun yerine kaydı koru, sadece cache'i güncelle.
        if src_is_pdf and dest_is_pdf:
            src_name = to_upper_pdf_name(event.src_path)
            dest_name = to_upper_pdf_name(event.dest_path)
            if src_name == dest_name:
                was_debounced = self._cancel_debounce(event.src_path)
                resolved_src = str(Path(event.src_path).resolve())
                resolved_dest = str(Path(event.dest_path).resolve())
                cache = load_scan_cache()
                if was_debounced:
                    # Daha önce yüklenmemişti — yeni yolda yükle
                    if resolved_src in cache:
                        cache[resolved_dest] = cache.pop(resolved_src)
                        save_scan_cache(cache)
                    clear_failed_file(event.src_path)
                    print(f"[FOLDER-MOVE] Klasör değişti, bekleyen yüklemeye devam: {dest_name}", flush=True)
                    self._schedule_upload(event.dest_path, delay=RENAME_DEBOUNCE_SECONDS, reason="klasör taşındı")
                else:
                    # Zaten sunucuda — kaydı koru, sadece cache yolunu güncelle
                    if resolved_src in cache:
                        cache[resolved_dest] = cache.pop(resolved_src)
                        save_scan_cache(cache)
                    clear_failed_file(event.src_path)
                    print(f"[FOLDER-MOVE] Klasör değişti, kayıt korundu: {dest_name}", flush=True)
                log_file_change("renamed", dest_name, folder_path=str(Path(event.dest_path).parent), branch_id=self.branch_id, branch_name=self.branch_name, old_file_name=src_name)
                return

        # Eski yoldaki debounce timer'ı iptal et (dosya yüklenmesin, ismi değişti)
        was_debounced = False
        if src_is_pdf:
            was_debounced = self._cancel_debounce(event.src_path)

        # Eski PDF kaydını sunucudan sil (sadece debounce yoksa, yani daha önce yüklenmişse)
        if src_is_pdf and not was_debounced:
            old_name = to_upper_pdf_name(event.src_path)
            try:
                print(f"[RENAME] Eski kayıt siliniyor: {old_name}", flush=True)
                throttle_upload_request()
                resp = requests.post(
                    DELETE_FILE_URL,
                    json={"file_name": old_name},
                    headers={"X-Watcher-Token": CONFIG["agent_token"]},
                    timeout=30,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if data.get("deleted"):
                        print(f"[OK] Eski kayıt silindi: {old_name}", flush=True)
                    else:
                        print(f"[INFO] Eski kayıt bulunamadı: {old_name}", flush=True)
                else:
                    print(f"[WARN] Eski kayıt silinemedi: {resp.status_code}", flush=True)
            except Exception as err:
                print(f"[WARN] Eski kayıt silme hatası: {err}", flush=True)
        elif was_debounced:
            print(f"[RENAME] Debounce iptal edildi, sunucuya hiç yüklenmemişti: {to_upper_pdf_name(event.src_path)}", flush=True)

        if src_is_pdf:
            clear_failed_file(event.src_path)
            # Cache'den eski yolu temizle
            resolved_src = str(Path(event.src_path).resolve())
            cache = load_scan_cache()
            if resolved_src in cache:
                del cache[resolved_src]
                save_scan_cache(cache)

        # Yeni PDF'yi yükle — kısa debounce ile (kullanıcı ismi tekrar düzeltebilir)
        if dest_is_pdf:
            old_name = to_upper_pdf_name(event.src_path) if src_is_pdf else None
            log_file_change("renamed", to_upper_pdf_name(event.dest_path), folder_path=str(Path(event.dest_path).parent), branch_id=self.branch_id, branch_name=self.branch_name, old_file_name=old_name)
            print(f"[RENAME] Yeni dosya {RENAME_DEBOUNCE_SECONDS}s sonra yüklenecek: {to_upper_pdf_name(event.dest_path)}", flush=True)
            self._schedule_upload(event.dest_path, delay=RENAME_DEBOUNCE_SECONDS, reason="rename sonrası düzeltme olabilir")

    def on_deleted(self, event):
        if event.is_directory or not event.src_path.lower().endswith(".pdf"):
            return
        if not self._is_ready():
            return
        deleted_name = to_upper_pdf_name(event.src_path)
        # Debounce bekleyen yüklemeyi iptal et — dosya silindiyse yüklemeye gerek yok
        was_debounced = self._cancel_debounce(event.src_path)
        if was_debounced:
            print(f"[DELETE] Debounce iptal edildi, sunucuya hiç yüklenmemişti: {deleted_name}", flush=True)
            clear_failed_file(event.src_path)
            resolved = str(Path(event.src_path).resolve())
            cache = load_scan_cache()
            if resolved in cache:
                del cache[resolved]
                save_scan_cache(cache)
            log_file_change("deleted", deleted_name, folder_path=str(Path(event.src_path).parent), branch_id=self.branch_id, branch_name=self.branch_name)
            return
        log_file_change("deleted", deleted_name, folder_path=str(Path(event.src_path).parent), branch_id=self.branch_id, branch_name=self.branch_name)
        print(f"[DELETE] Dosya silindi, kayıt kaldırılıyor: {deleted_name}", flush=True)
        try:
            throttle_upload_request()
            resp = requests.post(
                DELETE_FILE_URL,
                json={"file_name": deleted_name},
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=30,
            )
            if resp.status_code == 200:
                data = resp.json()
                if data.get("deleted"):
                    print(f"[OK] Kayıt silindi: {deleted_name}", flush=True)
                else:
                    print(f"[INFO] Kayıt bulunamadı: {deleted_name}", flush=True)
            else:
                print(f"[WARN] Kayıt silinemedi: {resp.status_code}", flush=True)
        except Exception as err:
            print(f"[WARN] Silme hatası: {err}", flush=True)
        # Cache ve failed queue temizliği
        clear_failed_file(event.src_path)
        resolved = str(Path(event.src_path).resolve())
        cache = load_scan_cache()
        if resolved in cache:
            del cache[resolved]
            save_scan_cache(cache)


_periodic_scan_counter = 0
CACHE_VERIFY_EVERY_N_SCANS = 10

def scan_and_sync(watched_folders, folder_branch_map, branch_name_map=None, is_initial=False, verify_cache=False, fast_startup=False):
    if branch_name_map is None:
        branch_name_map = {}
    print("\\n" + "=" * 60, flush=True)
    print("TARAMA BAŞLATILIYOR" + (" (İLK BAŞLANGIÇ)" if is_initial else "") + (" (CACHE DOĞRULAMA)" if verify_cache else ""), flush=True)
    print("=" * 60, flush=True)

    all_pdfs = []
    cache = load_scan_cache()
    updated_cache = dict(cache)
    failed_queue = load_failed_queue()
    scan_had_errors = False  # Herhangi bir klasör okunamadıysa True — silme işlemleri güvenli değil

    for folder_path in watched_folders:
        try:
            # [SCAN] satırını taramadan ÖNCE yaz — hangi klasörde olduğumuz görünsün
            # (Google Drive / Yandex gibi bulut sürücülerde tarama uzun sürebilir)
            print(f"[SCAN] {folder_path}", flush=True)
            pdf_files = []
            dir_count = 0
            last_progress_at = time.time()
            failed_dirs = []

            def _walk_error(err):
                failed_path = getattr(err, 'filename', None) or str(err)
                failed_dirs.append(failed_path)
                print(f"       [WARN] Alt klasör okunamadı (tekrar denenecek): {failed_path}", flush=True)

            def _scan_tree(base_path):
                nonlocal dir_count, last_progress_at
                for root, dirs, files in os.walk(base_path, onerror=_walk_error):
                    dir_count += 1
                    for fname in files:
                        if fname.lower().endswith(".pdf"):
                            pdf_files.append(Path(root) / fname)
                    # Her 15 saniyede bir ilerleme yaz — donmuş gibi görünmesin
                    if time.time() - last_progress_at >= 15:
                        print(f"       ... taranıyor: {dir_count} klasör, {len(pdf_files)} PDF bulundu (devam ediyor)", flush=True)
                        last_progress_at = time.time()

            _scan_tree(folder_path)

            # Okunamayan klasörleri 3 kez yeniden dene (bulut sürücü geçici hatası olabilir)
            retry_round = 0
            while failed_dirs and retry_round < 3:
                retry_round += 1
                retry_list = failed_dirs
                failed_dirs = []
                print(f"       [RETRY {retry_round}/3] {len(retry_list)} okunamayan klasör 10s sonra tekrar denenecek...", flush=True)
                time.sleep(10)
                for retry_path in retry_list:
                    if retry_path and os.path.isdir(retry_path):
                        _scan_tree(retry_path)

            if failed_dirs:
                scan_had_errors = True
                print(f"", flush=True)
                print(f"       {'!'*50}", flush=True)
                print(f"       [KRİTİK] {len(failed_dirs)} klasör 3 denemeye rağmen OKUNAMADI!", flush=True)
                print(f"       Bu klasörlerdeki PDF'ler BU TARAMADA YÜKLENMEYECEK.", flush=True)
                print(f"       (5 dakika sonraki periyodik taramada tekrar denenecek)", flush=True)
                for fd in failed_dirs[:10]:
                    print(f"         ✗ {fd}", flush=True)
                print(f"       {'!'*50}", flush=True)

            print(f"       → {len(pdf_files)} PDF dosyası bulundu", flush=True)
            all_pdfs.extend(pdf_files)
        except Exception as error:
            scan_had_errors = True
            print(f"[ERROR] {folder_path} taranırken hata: {error}", flush=True)

    # Diskte aynı isimli (2+ kez olan) dosyaları raporla
    if is_initial and all_pdfs:
        from collections import Counter as _Counter
        _name_counter = _Counter()
        _name_paths = {}
        for _pdf in all_pdfs:
            _key = normalize_filename(_pdf.name)
            _name_counter[_key] += 1
            _name_paths.setdefault(_key, []).append(str(_pdf))
        _dups = [(k, c) for k, c in _name_counter.items() if c > 1]
        if _dups:
            print(f"\\n{'='*60}", flush=True)
            print(f"[DISK-DUP] Diskte {len(_dups)} farklı isim 2+ kez tekrar ediyor:", flush=True)
            print(f"{'='*60}", flush=True)
            for _k, _c in sorted(_dups, key=lambda x: -x[1]):
                print(f"  📄 {_k} ({_c} kopya)", flush=True)
                for _p in _name_paths.get(_k, []):
                    print(f"      → {_p}", flush=True)
            print(f"{'='*60}\\n", flush=True)
        else:
            print("[DISK-DUP] Diskte tekrarlanan dosya yok. ✓", flush=True)

    if not all_pdfs:
        print("[INFO] Klasörlerde PDF bulunamadı", flush=True)
        save_scan_cache(updated_cache)
        return

    # Diskte artık olmayan dosyaları cache'den temizle
    # SADECE cache'den kaldır, sunucudan SİLME — yanlış silmeleri önlemek için
    # Sunucudan silme işlemi sadece watchdog on_deleted olayı ile olur (gerçek zamanlı)
    # Cache'deki eski/geçersiz yollar sadece cache'den temizlenir
    print(f"[CACHE] {len(all_pdfs)} dosya için disk imzaları çıkarılıyor (network drive yavaş olabilir)...", flush=True)
    current_disk_paths = set()
    for pdf in all_pdfs:
        current_disk_paths.add(str(pdf.resolve()))
        # Windows'ta büyük/küçük harf farkını da yakala
        current_disk_paths.add(str(pdf.resolve()).lower())

    stale_cache_entries = []
    for cached_path in list(updated_cache.keys()):
        # Cache yolunun disk taramasında bulunup bulunmadığını kontrol et
        if cached_path not in current_disk_paths and cached_path.lower() not in current_disk_paths:
            # Ek güvenlik: os.path.exists ile de kontrol et
            if not os.path.exists(cached_path):
                stale_cache_entries.append(cached_path)

    if stale_cache_entries:
        print(f"[CACHE-CLEANUP] {len(stale_cache_entries)} eski cache kaydı temizleniyor.", flush=True)
        for cached_path in stale_cache_entries:
            del updated_cache[cached_path]
            clear_failed_file(cached_path)
        save_scan_cache(updated_cache)

    # Reverse-sync ve cache-verify orphan kontrolü için kullanılan değişkenleri önceden tanımla
    # (is_initial False olduğunda da aşağıda referans verildiği için UnboundLocalError'u önler)
    server_files_with_folders = []
    disk_file_names = set()
    server_unreachable = False  # Sunucuya ulaşılamadıysa (DNS/ağ hatası) cache doğrulamasını atla

    # TERS SENKRONIZASYON: Sunucudaki dosyaları çek, diskte olmayanları tespit et
    # Bu adım watcher kapalıyken silinen dosyaları yakalar
    # Sadece ilk başlangıç taramasında çalışır (periyodik taramada çalışmaz)
    if is_initial and not fast_startup:
        # Disk dosya isimlerini TEK YÖNLÜ normalize et: Türkçe İ/I/ı → i, fazla boşlukları
        # tek boşluğa indir, küçük harfe çevir. Sunucu tarafıyla (reportDiskFiles) BİREBİR
        # aynı normalizasyon — upper/lower gidip gelme asimetrisi sahte orphan üretiyordu.
        for pdf in all_pdfs:
            disk_file_names.add(norm_match_name(str(pdf.name)))

        try:
            print("[REVERSE-SYNC] Sunucudaki dosya listesi kontrol ediliyor...", flush=True)
            resp = requests.get(
                GET_SERVER_FILES_URL,
                headers={"X-Watcher-Token": CONFIG["agent_token"]},
                timeout=60,
            )
            if resp.status_code == 200:
                server_data = resp.json()
                server_files_with_folders = server_data.get("files_with_folders", [])
                # Eski format uyumluluğu: files_with_folders yoksa files kullan
                if not server_files_with_folders:
                    server_files_with_folders = [{"name": f, "folder": ""} for f in server_data.get("files", [])]

                # SADECE bu bilgisayarda izlenen şubelerin dosyalarını dikkate al
                active_branch_ids = set(folder_branch_map.values())
                total_server_count = len(server_files_with_folders)
                server_files_with_folders = [
                    item for item in server_files_with_folders
                    if not (isinstance(item, dict) and item.get("branch_id", "") and item.get("branch_id") not in active_branch_ids)
                ]
                print(f"[REVERSE-SYNC] Sunucuda {len(server_files_with_folders)} dosya (izlenen şubeler, toplam: {total_server_count}), diskte {len(all_pdfs)} dosya.", flush=True)

                # Sunucuda olup diskte olmayan dosyaları bul
                orphan_files = []
                for item in server_files_with_folders:
                    server_name = item.get("name", "") if isinstance(item, dict) else item
                    server_folder = item.get("folder", "") if isinstance(item, dict) else ""
                    server_branch = item.get("branch_name", item.get("branch", "")) if isinstance(item, dict) else ""
                    server_branch_id = item.get("branch_id", "") if isinstance(item, dict) else ""
                    
                    # SADECE bu bilgisayarda izlenen şubelerin dosyalarını orphan kontrolüne sok!
                    if server_branch_id and server_branch_id not in active_branch_ids:
                        continue

                    if norm_match_name(server_name) not in disk_file_names:
                        orphan_files.append({"name": server_name, "folder": server_folder, "branch": server_branch, "branch_id": server_branch_id})

                if orphan_files:
                    print(f"", flush=True)
                    print(f"{'='*60}", flush=True)
                    print(f"[REVERSE-SYNC] {len(orphan_files)} dosya sunucuda var ama diskte bulunamadı!", flush=True)
                    print(f"", flush=True)
                    for item in orphan_files[:30]:
                        folder_display = item.get("folder", "") or ""
                        branch_display = item.get("branch", "") or ""
                        info_parts = []
                        if branch_display:
                            info_parts.append(f"Şube: {branch_display}")
                        if folder_display:
                            info_parts.append(f"Klasör: {folder_display}")
                        info_text = " | ".join(info_parts) if info_parts else "(bilgi yok)"
                        name_prefix = f"[{info_text}] " if info_parts else ""
                        print(f"  🗑️  {name_prefix}{item['name']}", flush=True)
                    if len(orphan_files) > 30:
                        print(f"  ... ve {len(orphan_files) - 30} dosya daha", flush=True)
                    print(f"{'='*60}", flush=True)

                    # ŞUBE-BAZLI GÜVENLİK: Bir şubenin diskte HİÇ PDF'i yoksa ama sunucuda o şubeye
                    # ait kayıt varsa, o şube neredeyse kesinlikle bir yol/senkronizasyon sorunu yaşıyor
                    # (klasör bulunamadı, yanlış sürücü, boş geldi). O şubeye ait orphan'ları SİLME.
                    disk_pdf_count_by_branch = {}
                    for _pdf in all_pdfs:
                        _bid = None
                        for _parent in [_pdf.parent, *_pdf.parents]:
                            _pk = normalize_path(str(_parent))
                            if _pk in folder_branch_map:
                                _bid = folder_branch_map[_pk]
                                break
                        if _bid:
                            disk_pdf_count_by_branch[_bid] = disk_pdf_count_by_branch.get(_bid, 0) + 1
                    unsafe_branch_ids = set()
                    for item in orphan_files:
                        obid = item.get("branch_id", "")
                        if obid and disk_pdf_count_by_branch.get(obid, 0) == 0:
                            unsafe_branch_ids.add(obid)
                    if unsafe_branch_ids:
                        blocked = [item for item in orphan_files if item.get("branch_id", "") in unsafe_branch_ids]
                        orphan_files = [item for item in orphan_files if item.get("branch_id", "") not in unsafe_branch_ids]
                        unsafe_names = ", ".join(sorted({branch_name_map.get(b, b) for b in unsafe_branch_ids}))
                        print(f"[REVERSE-SYNC] ⛔ ŞUBE KİLİDİ: '{unsafe_names}' şubesinin diskte hiç dosyası yok ama sunucuda kaydı var.", flush=True)
                        print(f"               Bu bir yol/senkronizasyon sorunudur. Bu şube(ler)deki {len(blocked)} kayıt SİLİNMEYECEK.", flush=True)

                    # OTOMATİK SİLME KALDIRILDI: Watcher artık orphan kayıtları KENDİLİĞİNDEN SİLMEZ.
                    # Gerçek/geçerli poliçelerin yanlışlıkla silinmesine yol açtığı için (aynı dosya
                    # hem orphan hem "diskte var" listesine düşebiliyordu), silme yetkisi tamamen
                    # kullanıcıya bırakıldı. Orphan listesi yalnızca RAPORLANIR; silmek için
                    # uygulamadaki 'Orphan'ları Sil' butonu kullanılmalıdır.
                    print(f"[REVERSE-SYNC] ℹ️  {len(orphan_files)} olası yetim kayıt tespit edildi — OTOMATİK SİLİNMEDİ.", flush=True)
                    print(f"               Bu kayıtlar yalnızca raporlandı. Silmek istiyorsanız uygulamadaki 'Orphan'ları Sil' butonunu kullanın.", flush=True)
                else:
                    print(f"[REVERSE-SYNC] Tüm sunucu dosyaları diskte mevcut. ✓", flush=True)

                # YENİ: Diskte var ama sunucuda olmayan dosyaları da listele ve cache'den çıkar
                # Böylece bir sonraki tarama bunları tekrar yüklemeyi deneyecek
                server_norm_set = set()
                for item in server_files_with_folders:
                    server_name = item.get("name", "") if isinstance(item, dict) else item
                    server_branch_id = item.get("branch_id", "") if isinstance(item, dict) else ""
                    
                    if server_branch_id and server_branch_id not in active_branch_ids:
                        continue

                    server_norm_set.add(norm_match_name(server_name))

                missing_on_server = []
                for pdf in all_pdfs:
                    if norm_match_name(pdf.name) not in server_norm_set:
                        missing_on_server.append(pdf)

                if missing_on_server:
                    print(f"", flush=True)
                    print(f"{'='*60}", flush=True)
                    print(f"[REVERSE-SYNC] {len(missing_on_server)} dosya DİSKTE var ama SUNUCUDA YOK!", flush=True)
                    print(f"{'='*60}", flush=True)
                    for pdf in missing_on_server[:30]:
                        branch_id = None
                        for parent in [pdf.parent, *pdf.parents]:
                            parent_key = normalize_path(str(parent))
                            if parent_key in folder_branch_map:
                                branch_id = folder_branch_map[parent_key]
                                break
                        b_name = branch_name_map.get(branch_id, "Bilinmeyen") if branch_id else "Bilinmeyen"
                        folder_display = os.path.basename(str(pdf.parent)) or str(pdf.parent)
                        
                        print(f"  ⚠️  {to_upper_pdf_name(str(pdf))}", flush=True)
                        print(f"      📁 Şube: {b_name} | Klasör: {folder_display}", flush=True)
                    if len(missing_on_server) > 30:
                        print(f"  ... ve {len(missing_on_server) - 30} dosya daha", flush=True)
                    print(f"{'='*60}", flush=True)

                    # Cache'den çıkar — sonraki adım bunları tekrar yükleyecek
                    removed_count = 0
                    for pdf in missing_on_server:
                        rp = str(pdf.resolve())
                        if rp in updated_cache:
                            del updated_cache[rp]
                            removed_count += 1
                        clear_failed_file(rp)
                    if removed_count > 0:
                        print(f"[REVERSE-SYNC] {removed_count} dosya cache'den çıkarıldı, bu taramada yüklenmeyi deneyecek.", flush=True)
                        save_scan_cache(updated_cache)
            else:
                print(f"[WARN] Sunucu dosya listesi alınamadı: {resp.status_code}", flush=True)
                server_unreachable = True
        except Exception as err:
            print(f"[WARN] Ters senkronizasyon hatası: {err}", flush=True)
            print(f"[WARN] Sunucuya ulaşılamıyor — cache doğrulaması ve orphan kontrolü GÜVENLİK için atlanıyor.", flush=True)
            server_unreachable = True

    # Cache'deki ve cache'de olmayan dosyaların sunucu durumunu kontrol et
    uncached_names = []
    uncached_name_to_paths = {}
    cached_names = []
    cached_name_to_paths = {}
    cached_count = 0
    _sig_progress_at = time.time()
    _sig_count = 0
    _file_sigs = {}  # resolved_path -> signature (ikinci döngüde tekrar os.stat yapmamak için)
    for pdf in all_pdfs:
        _sig_count += 1
        if time.time() - _sig_progress_at >= 15:
            print(f"       ... imza çıkılıyor: {_sig_count}/{len(all_pdfs)} (cached: {cached_count})", flush=True)
            _sig_progress_at = time.time()
        resolved_path = str(pdf.resolve())
        try:
            signature = get_file_signature(str(pdf))
            _file_sigs[resolved_path] = signature
        except (FileNotFoundError, OSError) as _sig_err:
            # Bulut sürücü (Google Drive/Yandex) dosyayı tarama sırasında geçici kaldırmış olabilir — atla, çökme
            print(f"[SKIP] Dosya erişilemedi, atlanıyor: {os.path.basename(str(pdf))} ({_sig_err})", flush=True)
            continue
        upload_name = to_upper_pdf_name(str(pdf))
        key = normalize_filename(upload_name)
        if updated_cache.get(resolved_path) == signature:
            cached_count += 1
            # Cache'deki dosyaları da kaydet — sunucu kontrolü için
            if key not in cached_name_to_paths:
                cached_name_to_paths[key] = []
                cached_names.append(upload_name)
            cached_name_to_paths[key].append(resolved_path)
            continue
        uncached_names.append(upload_name)
        if key not in uncached_name_to_paths:
            uncached_name_to_paths[key] = []
        uncached_name_to_paths[key].append(resolved_path)
    print(f"[CACHE] İmza çıkma tamam: {cached_count} cached, {len(uncached_names)} uncached", flush=True)

    # Cache'de olmayan dosyaların sunucu kontrolü
    if uncached_names and not fast_startup and not server_unreachable:
        print(f"[SYNC] {cached_count} dosya cache'de mevcut, {len(uncached_names)} dosyanın sunucu durumu kontrol ediliyor...", flush=True)
        # Şube bazlı grupla: her upload_name'in ilk yolundan şubeyi çöz
        _uncached_pairs = [
            (uname, resolve_branch_for_path(Path(uncached_name_to_paths[normalize_filename(uname)][0]), folder_branch_map))
            for uname in uncached_names if uncached_name_to_paths.get(normalize_filename(uname))
        ]
        on_server = check_existing_grouped_by_branch(_uncached_pairs)
        not_on_server_count = 0
        backfilled_count = 0
        for upload_name in uncached_names:
            key = normalize_filename(upload_name)
            paths = uncached_name_to_paths.get(key, [])
            if norm_match_name(upload_name) in on_server:
                # Sunucuda var ama cache'de yok — cache'e ekle (backfill)
                for path in paths:
                    if path not in updated_cache:
                        try:
                            sig = get_file_signature(path)
                            updated_cache[path] = sig
                            backfilled_count += 1
                        except Exception:
                            pass
            else:
                # Sunucuda yok — cache'den de çıkar (varsa)
                for path in paths:
                    if path in updated_cache:
                        del updated_cache[path]
                        not_on_server_count += 1
        if backfilled_count > 0:
            print(f"[SYNC] {backfilled_count} dosya sunucuda doğrulanıp cache'e eklendi.", flush=True)
        if not_on_server_count > 0:
            print(f"[SYNC] Sunucuda olmayan {not_on_server_count} dosya cache'den çıkarıldı, tekrar yüklenecek.", flush=True)
        save_scan_cache(updated_cache)
        if not_on_server_count == 0 and backfilled_count == 0:
            print(f"[SYNC] Kontrol edilen dosyalar sunucuda mevcut.", flush=True)

    # Cache'deki dosyaların sunucu kontrolü (sunucudan silinmiş olabilir)
    # Sadece ilk başlangıçta veya her N taramada bir çalışır (performans için)
    if (is_initial or verify_cache) and not fast_startup and cached_names and not server_unreachable:
        print(f"[CACHE-VERIFY] Cache'deki {len(cached_names)} dosyanın sunucu durumu doğrulanıyor...", flush=True)
        _cached_pairs = [
            (uname, resolve_branch_for_path(Path(cached_name_to_paths[normalize_filename(uname)][0]), folder_branch_map))
            for uname in cached_names if cached_name_to_paths.get(normalize_filename(uname))
        ]
        cached_on_server = check_existing_grouped_by_branch(_cached_pairs)
        removed_from_cache = 0
        for upload_name in cached_names:
            key = normalize_filename(upload_name)
            if norm_match_name(upload_name) not in cached_on_server:
                paths = cached_name_to_paths.get(key, [])
                for path in paths:
                    if path in updated_cache:
                        del updated_cache[path]
                        removed_from_cache += 1
                        print(f"[CACHE-VERIFY] Sunucuda yok, cache'den çıkarıldı: {upload_name}", flush=True)
        
        # ÖZEL KONTROL: Sunucuda olan ama diskte OLMAYAN tüm dosyaları kontrol et
        # Reverse-sync'in işlemediği orphan'ları yakalaması için
        if server_files_with_folders and is_initial:
            print(f"[CACHE-VERIFY] Sunucuda {len(server_files_with_folders)} dosya, diskte {len(all_pdfs)} dosya — eksikler kontrol ediliyor...", flush=True)
            active_branch_ids = set(folder_branch_map.values())
            orphan_check_count = 0
            for item in server_files_with_folders:
                server_name = item.get("name", "") if isinstance(item, dict) else item
                server_branch_id = item.get("branch_id", "") if isinstance(item, dict) else ""
                
                if server_branch_id and server_branch_id not in active_branch_ids:
                    continue

                if norm_match_name(server_name) not in disk_file_names:
                    orphan_check_count += 1
                    if orphan_check_count <= 30:  # İlk 30'unu yazdır
                        _ob = item.get("branch_name", item.get("branch", "")) if isinstance(item, dict) else ""
                        _of = item.get("folder", "") if isinstance(item, dict) else ""
                        _prefix = " | ".join([p for p in [_ob, _of] if p])
                        _prefix = f"[{_prefix}] " if _prefix else ""
                        print(f"[CACHE-VERIFY-ORPHAN] Sunucuda var, diskte yok: {_prefix}{server_name}", flush=True)
            if orphan_check_count > 30:
                print(f"[CACHE-VERIFY-ORPHAN] ... ve {orphan_check_count - 30} dosya daha", flush=True)
        
        if removed_from_cache > 0:
            print(f"[CACHE-VERIFY] {removed_from_cache} dosya sunucuda bulunamadı, tekrar yüklenecek.", flush=True)
            save_scan_cache(updated_cache)
        else:
            print(f"[CACHE-VERIFY] Tüm cache dosyaları sunucuda mevcut. ✓", flush=True)

    files_to_check = []
    uploaded_count = 0
    skipped_count = 0
    retry_success_count = 0
    now = int(time.time())

    _ftc_progress_at = time.time()
    _ftc_count = 0
    for pdf in all_pdfs:
        _ftc_count += 1
        if time.time() - _ftc_progress_at >= 15:
            print(f"       ... yüklemeye adaylar belirleniyor: {_ftc_count}/{len(all_pdfs)} (skip: {skipped_count})", flush=True)
            _ftc_progress_at = time.time()
        resolved_path = str(pdf.resolve())
        # İmzayı ilk döngüden yeniden kullan — tekrar os.stat yapma (network drive'da çok yavaş)
        signature = _file_sigs.get(resolved_path)
        if signature is None:
            continue  # ilk döngüde erişilemeyip atlanmış
        failed_info = failed_queue.get(resolved_path)
        should_retry_failed = failed_info and (now - int(failed_info.get("last_failed_at", 0)) >= RETRY_INTERVAL_SECONDS)

        if updated_cache.get(resolved_path) == signature and not should_retry_failed:
            skipped_count += 1
            continue

        files_to_check.append((pdf, resolved_path, signature, bool(should_retry_failed)))

    existing_file_names = set()
    # Dosyaları ŞUBE BAZLI grupla ve sunucuyu her şube için ayrı sorgula.
    # Böylece sunucu tüm DB'yi (21 şube) yüklemek zorunda kalmaz → 502 yok, doğru eşleşme.
    # KRİTİK: fast_startup olsa bile bu kontrol ŞART — yoksa zaten sistemde olan dosyalar
    # tamamen yüklenip sonra "SKIP" dönüyor (network/bant genişliği israfı + çok yavaş).
    name_branch_pairs = [
        (pdf.name, resolve_branch_for_path(pdf, folder_branch_map))
        for pdf, _, _, is_retry in files_to_check if not is_retry
    ]
    if name_branch_pairs:
        print(f"[INFO] Sunucudaki dosyalar şube bazlı kontrol ediliyor: {len(name_branch_pairs)}", flush=True)
        existing_file_names = check_existing_grouped_by_branch(name_branch_pairs)
        print(f"[INFO] Sunucuda bulunan eşleşme: {len(existing_file_names)}", flush=True)

    pending_upload_total = 0
    for pdf, _, _, is_retry in files_to_check:
        if norm_match_name(pdf.name) in existing_file_names and not is_retry:
            continue
        pending_upload_total += 1

    set_upload_progress(pending_upload_total, 0)

    # Bulk upload modu: bekleyen dosya varsa debounce'u kapat
    global _bulk_upload_mode
    if pending_upload_total > 0:
        _bulk_upload_mode = True
        print(f"[BULK] Bulk upload modu aktif — debounce devre dışı ({pending_upload_total} dosya)", flush=True)

    if pending_upload_total > 0:
        print(f"[WARM-UP] Yükleme fonksiyonları uyandırılıyor ({pending_upload_total} dosya yüklenecek)...", flush=True)
        warm_up_push_endpoints()

    unsynced_files = []

    debounce_skipped_count = 0
    # 1. Aşama: Yükleme görevlerini hazırla (filtrele, şube çöz, debounce uygula)
    upload_tasks = []
    for pdf, resolved_path, signature, is_retry in files_to_check:
        if norm_match_name(pdf.name) in existing_file_names and not is_retry:
            with _cache_lock:
                updated_cache[resolved_path] = signature
            skipped_count += 1
            continue

        # DEBOUNCE: İlk tarama hariç, dosya son DEBOUNCE_SECONDS saniye içinde değiştirildiyse
        # yüklemeyi atla — dosya henüz isim değişikliğine uğrayabilir
        if not is_initial and not is_retry:
            file_age = now - signature.get("mtime", 0)
            if file_age < DEBOUNCE_SECONDS:
                debounce_skipped_count += 1
                print(f"[SCAN-DEBOUNCE] {os.path.basename(str(pdf))} — {file_age}s önce değişti, {DEBOUNCE_SECONDS}s dolmadı, sonraki taramaya bırakılıyor", flush=True)
                continue

        branch_id = None
        for parent in [pdf.parent, *pdf.parents]:
            parent_key = normalize_path(str(parent))
            if parent_key in folder_branch_map:
                branch_id = folder_branch_map[parent_key]
                break

        if not branch_id:
            print(f"[ERROR] Şube bulunamadı: {pdf.name} ({pdf.parent})", flush=True)
            unsynced_files.append(f"Şube bulunamadı: {pdf.name} | Klasör: {pdf.parent}")
            mark_failed_file(resolved_path, "", "branch_not_found")
            continue

        b_name = branch_name_map.get(branch_id, "")
        upload_tasks.append((pdf, resolved_path, signature, is_retry, branch_id, b_name))

    # 2. Aşama: Paralel yükleme (4 worker)
    if upload_tasks:
        print(f"[PARALLEL] {len(upload_tasks)} dosya paralel yükleniyor (4 worker)...", flush=True)

        def _do_upload(task, seq):
            pdf, resolved_path, signature, is_retry, branch_id, b_name = task
            success = upload_pdf_file(str(pdf), branch_id, branch_name=b_name, seq=seq)
            return (pdf, resolved_path, signature, is_retry, branch_id, b_name, success)

        with ThreadPoolExecutor(max_workers=4) as upload_pool:
            futures = [upload_pool.submit(_do_upload, t, i) for i, t in enumerate(upload_tasks, start=1)]
            for future in as_completed(futures):
                pdf, resolved_path, signature, is_retry, branch_id, b_name, success = future.result()
                with _cache_lock:
                    if success is True:
                        updated_cache[resolved_path] = signature
                        if is_retry:
                            retry_success_count += 1
                        else:
                            uploaded_count += 1
                            log_file_change("created", to_upper_pdf_name(str(pdf)), folder_path=str(pdf.parent), branch_id=branch_id, branch_name=b_name)
                    elif success is None:
                        pass  # Boş dosya — uyarı listesine ekleme, sonraki taramada tekrar denenecek
                    else:
                        unsynced_files.append(f"{pdf.name} | Klasör: {pdf.parent}")

    # Sunucuda zaten var olan ama cache'de olmayan dosyaları da cache'e kaydet
    # Bu sayede bir sonraki taramada gereksiz sunucu kontrolü yapılmaz
    cache_backfill_count = 0
    for pdf in all_pdfs:
        resolved_path = str(pdf.resolve())
        if resolved_path not in updated_cache:
            signature = _file_sigs.get(resolved_path)
            if signature and norm_match_name(str(pdf.name)) in existing_file_names:
                updated_cache[resolved_path] = signature
                cache_backfill_count += 1

    if cache_backfill_count > 0:
        print(f"[CACHE-BACKFILL] {cache_backfill_count} dosya sunucuda doğrulanıp cache'e eklendi.", flush=True)

    if debounce_skipped_count > 0:
        print(f"[SCAN-DEBOUNCE] {debounce_skipped_count} dosya henüz {DEBOUNCE_SECONDS}s dolmadığı için ertelendi.", flush=True)

    print(
        f"[INFO] Başlangıç taraması tamamlandı - Yeni yüklenen: {uploaded_count}, Tekrar başarılı: {retry_success_count}, Atlanan: {skipped_count}",
        flush=True,
    )

    # Bulk upload bitti — debounce'u tekrar aç
    if _bulk_upload_mode:
        _bulk_upload_mode = False
        print(f"[BULK] Bulk upload modu kapatıldı — debounce tekrar aktif ({DEBOUNCE_SECONDS}s)", flush=True)

    if unsynced_files:
        print("[WARN] Yüklenemeyen veya eşitlenemeyen dosyalar:", flush=True)
        for file_name in unsynced_files:
            print(f"       - {file_name}", flush=True)

    save_scan_cache(updated_cache)

    # Disk dosya listesini sunucuya raporla (orphan tespiti için)
    if is_initial:
        try:
            disk_report = []
            for pdf in all_pdfs:
                branch_id = None
                for parent in [pdf.parent, *pdf.parents]:
                    parent_key = normalize_path(str(parent))
                    if parent_key in folder_branch_map:
                        branch_id = folder_branch_map[parent_key]
                        break
                disk_report.append({
                    "name": to_upper_pdf_name(str(pdf)),
                    "folder": str(pdf.parent),
                    "branch_id": branch_id or "",
                })
            print(f"[REPORT-DISK] {len(disk_report)} dosya sunucuya raporlanıyor...", flush=True)
            # Ağ/DNS hatasına karşı 3 kez dene — bu rapor uygulamadaki 'Orphan'ları Sil'
            # butonunun kullandığı listeyi oluşturur, başarısız olursa buton 0/0 der.
            resp = None
            for _rd_attempt in range(3):
                try:
                    resp = requests.post(
                        REPORT_DISK_FILES_URL,
                        json={"disk_files": disk_report},
                        headers={"X-Watcher-Token": CONFIG["agent_token"]},
                        timeout=120,
                    )
                    break
                except Exception as _rd_err:
                    print(f"[REPORT-DISK] Deneme {_rd_attempt + 1}/3 başarısız: {_rd_err}", flush=True)
                    if _rd_attempt < 2:
                        time.sleep(10)
            if resp is None:
                raise Exception("Sunucuya ulaşılamadı (3 deneme)")
            if resp.status_code == 200:
                data = resp.json()
                orphan_count = data.get("orphan_count", 0)
                if orphan_count > 0:
                    print(f"[REPORT-DISK] ⚠️  {orphan_count} orphan kayıt tespit edildi ve sunucuya kaydedildi.", flush=True)
                    print(f"[REPORT-DISK] 👉 Uygulamadan 'Orphan'ları Sil' butonuyla temizleyebilirsiniz.", flush=True)
                    for orphan in data.get("orphans", [])[:20]:
                        print(f"  🗑️  {orphan.get('file_name', '?')} | Şube: {orphan.get('branch_name', '?')}", flush=True)
                else:
                    print(f"[REPORT-DISK] Tüm sunucu kayıtları diskte mevcut. ✓", flush=True)
            else:
                print(f"[REPORT-DISK] Raporlama hatası: {resp.status_code}", flush=True)
        except Exception as err:
            print(f"[REPORT-DISK] Raporlama başarısız: {err}", flush=True)


def is_yandex_ready_for_scan(watched_folders):
    """Yandex Disk kontrolü kaldırıldı — her zaman tarama yapılır."""
    return True, "Yandex kontrolü devre dışı"


def run_periodic_scan(watched_folders, folder_branch_map, branch_name_map, stop_event):
    global _periodic_scan_counter
    while not stop_event.wait(PERIODIC_SCAN_INTERVAL_SECONDS):
        _periodic_scan_counter += 1
        should_verify = (_periodic_scan_counter % CACHE_VERIFY_EVERY_N_SCANS == 0)
        should_reverse_sync = (_periodic_scan_counter % REVERSE_SYNC_EVERY_N_SCANS == 0)
        if _periodic_scan_counter % 2 == 0:
            check_for_update()
        print(f"[INFO] Periyodik mini tarama başlatılıyor... (#{_periodic_scan_counter}){' [REVERSE-SYNC]' if should_reverse_sync else ''}", flush=True)
        try:
            scan_and_sync(watched_folders, folder_branch_map, branch_name_map=branch_name_map, is_initial=should_reverse_sync, verify_cache=should_verify)
        except Exception as _pscan_err:
            print(f"[WARN] Periyodik tarama hata verdi ama watcher devam ediyor: {_pscan_err}", flush=True)


def main():
    print("=" * 60, flush=True)
    print("PoliçeVeri PDF Watcher - Başlatılıyor", flush=True)
    print(f"Sürüm: {WATCHER_VERSION}", flush=True)
    print("=" * 60, flush=True)

    # Başlangıçta yeni bir sürüm varsa otomatik kur ve yeniden başlat.
    check_for_update()

    config_data = load_config()
    if not config_data:
        print("[ERROR] Yapılandırma yüklenemedi. 60 saniye sonra tekrar denenecek...", flush=True)
        # Sunucu geçici hata verirse watcher kapanmasın — tekrar dene
        while not config_data:
            time.sleep(60)
            config_data = load_config()
        print("[OK] Yapılandırma alındı, devam ediliyor.", flush=True)

    # Sürüm kontrolü
    latest_version = config_data.get("latest_version", "")
    if latest_version and latest_version != WATCHER_VERSION:
        print("", flush=True)
        print("!" * 60, flush=True)
        print(f"  ⚠️  YENİ SÜRÜM MEVCUT: {latest_version}", flush=True)
        print(f"  📌  Mevcut sürüm:       {WATCHER_VERSION}", flush=True)
        print(f"  🔗  Lütfen uygulamadan yeni watcher.py dosyasını indirin.", flush=True)
        print("!" * 60, flush=True)
        print("", flush=True)
    else:
        print(f"[OK] Sürüm güncel: {WATCHER_VERSION}", flush=True)

    observer = Observer()
    watched_folders = []
    folder_branch_map = {}
    branch_name_map = {}

    for branch in config_data.get("branches", []):
        branch_name = branch.get("name", "Bilinmeyen")
        branch_id = branch.get("id")
        branch_name_map[branch_id] = branch_name
        for raw_folder_path in branch.get("folder_paths", []):
            # ~ ile başlayan ancak ~/ veya ~\ olmayan yolları (örn: ~Yandex.Disk) düzelt
            if raw_folder_path.startswith("~") and not (raw_folder_path.startswith("~/") or raw_folder_path.startswith("~\\\\")):
                raw_folder_path = "~/" + raw_folder_path[1:]
                
            # ~ veya %USERPROFILE% gibi bilgisayara özel değişkenleri otomatik genişlet
            folder_path = os.path.expandvars(os.path.expanduser(raw_folder_path))
            # Slashes'ları Windows standartlarına uydur
            folder_path = os.path.normpath(folder_path)

            # ~ ile başlayan yol kullanıcı klasöründe bulunamadıysa, göreli kısmı
            # tüm sürücü harflerinde otomatik ara (Google Drive bir bilgisayarda C:\Users
            # altında, başka bilgisayarda G:\ / H:\ gibi sürücü harfinde bağlı olabilir).
            is_tilde = raw_folder_path.startswith("~/") or raw_folder_path.startswith("~\\\\")
            if is_tilde and not os.path.exists(folder_path):
                relative_part = os.path.normpath(raw_folder_path[2:])  # "~/" veya "~\\" sonrası
                found_alt = None
                # Önce yaygın sürücü harfleri, sonra tüm A-Z
                for drive_letter in list("GHDECFIJKLMNOPQRSTUVWXYZ"):
                    candidate = os.path.join(drive_letter + ":\\\\", relative_part)
                    if os.path.exists(candidate):
                        found_alt = candidate
                        break
                if found_alt:
                    print(f"[INFO] '{raw_folder_path}' kullanıcı klasöründe yok; otomatik bulundu: '{found_alt}'", flush=True)
                    folder_path = os.path.normpath(found_alt)

            if not os.path.exists(folder_path):
                global _missing_folder_count
                _missing_folder_count += 1
                print(f"[WARN] Klasör bulunamadı: '{folder_path}'", flush=True)
                print(f"       Girdiğiniz adres: '{raw_folder_path}'", flush=True)
                print(f"       Lütfen girdiğiniz adresin bilgisayarınızda tam olarak bu klasör yoluna denk geldiğinden emin olun.", flush=True)
                # TANI: Yolun hangi noktaya kadar mevcut olduğunu bul ve o klasörün içeriğini göster
                try:
                    probe = Path(folder_path)
                    existing_parent = None
                    for candidate in [probe, *probe.parents]:
                        if candidate.exists():
                            existing_parent = candidate
                            break
                    if existing_parent is not None and str(existing_parent) != folder_path:
                        print(f"       ↳ Mevcut olan en yakın üst klasör: '{existing_parent}'", flush=True)
                        try:
                            entries = sorted([e.name for e in os.scandir(existing_parent) if e.is_dir()])
                            if entries:
                                shown = entries[:20]
                                print(f"       ↳ Bu klasörün içindeki alt klasörler ({len(entries)} adet):", flush=True)
                                for entry_name in shown:
                                    print(f"           • {entry_name}", flush=True)
                                if len(entries) > 20:
                                    print(f"           ... ve {len(entries) - 20} klasör daha", flush=True)
                                print(f"       ↳ Doğru klasör adını yukarıdaki listeden bulup şube ayarındaki yolu düzeltin.", flush=True)
                            else:
                                print(f"       ↳ Bu klasörün içinde hiç alt klasör yok.", flush=True)
                        except Exception:
                            pass
                    else:
                        # Yolun kökü bile yok — genelde yanlış sürücü harfi (örn: G: bu bilgisayarda yok)
                        drive = os.path.splitdrive(folder_path)[0]
                        if drive:
                            print(f"       ↳ '{drive}' sürücüsü bu bilgisayarda bulunamadı. Google Drive/Yandex farklı bir harfte olabilir (örn: C:, D:, H:).", flush=True)
                        print(r"       ↳ Kullanıcı-bağımsız yollar için başına ~\ ekleyebilirsiniz (örn: ~\Ortak Drive'lar\...).", flush=True)
                except Exception:
                    pass
                continue

            normalized_folder = normalize_path(folder_path)
            folder_branch_map[normalized_folder] = branch_id
            observer.schedule(PDFEventHandler(branch_id, branch_name), folder_path, recursive=True)
            watched_folders.append(folder_path)
            print(f"[WATCH] {folder_path} [{branch_name}]", flush=True)

    if not watched_folders:
        print("\\n[ERROR] İzlenecek klasör bulunamadı.", flush=True)
        try:
            input("Çıkmak için Enter'a basın...")
        except (EOFError, KeyboardInterrupt):
            pass
        sys.exit(1)

    import socket as _socket
    watcher_id = _socket.gethostname()
    send_heartbeat(watcher_id, len(watched_folders), None)

    try:
        # Başlangıçta yeni dosyaları önce yükle; büyük önbellek/sunucu doğrulaması periyodik turda yapılır.
        scan_and_sync(watched_folders, folder_branch_map, branch_name_map=branch_name_map, is_initial=True, fast_startup=True)
    except Exception as _scan_err:
        # İlk tarama tek bir dosya/erişim hatasıyla çökmesin — logla ve izlemeye devam et
        import traceback as _tb
        print(f"[WARN] Başlangıç taraması hata verdi ama watcher devam ediyor: {_scan_err}", flush=True)
        print(_tb.format_exc(), flush=True)

    # Initial scan tamamlandı — event handler'ları aktif et
    # 5 saniye gecikme: filesystem'in henüz tetiklediği geç event'leri de yok say
    global _watcher_ready_at
    _watcher_ready_at = time.time() + 5
    print(f"[INFO] Event handler'lar 5 saniye sonra aktif olacak (geç gelen başlangıç event'leri yok sayılıyor)", flush=True)

    observer.start()
    stop_event = threading.Event()
    periodic_scan_thread = threading.Thread(
        target=run_periodic_scan,
        args=(watched_folders, folder_branch_map, branch_name_map, stop_event),
        daemon=True,
    )
    periodic_scan_thread.start()

    heartbeat_thread = threading.Thread(
        target=run_heartbeat_loop,
        args=(watcher_id, watched_folders, stop_event),
        daemon=True,
    )
    heartbeat_thread.start()

    print(f"\\n[OK] {len(watched_folders)} klasör izleniyor...", flush=True)
    print("Çıkmak için CTRL+C tuşuna basın.\\n", flush=True)

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\\n[INFO] Kapatılıyor...", flush=True)
        observer.stop()
    except Exception as error:
        print(f"\\n[ERROR] Beklenmedik hata: {error}", flush=True)
        observer.stop()
    finally:
        stop_event.set()
        try:
            observer.join()
        except Exception:
            pass
        print("[OK] Script durduruldu.", flush=True)
        try:
            input("Pencereyi kapatmak için Enter'a basın...")
        except (EOFError, KeyboardInterrupt):
            pass


if __name__ == "__main__":
    import traceback as _traceback
    _exit_reason = "normal"
    _exit_detail = ""
    try:
        main()
        _exit_reason = "main_returned"
    except SystemExit as _se:
        _exit_reason = "sys_exit"
        _exit_detail = f"exit code: {_se.code}"
    except KeyboardInterrupt:
        _exit_reason = "ctrl_c"
    except BaseException as _err:
        _exit_reason = "exception"
        _exit_detail = f"{type(_err).__name__}: {_err}\\n{_traceback.format_exc()}"

    # HER DURUMDA hatayı disk'e yaz — pencere kapansa bile log kalır
    try:
        log_path = Path(__file__).with_name("watcher_crash.log")
        with open(log_path, "a", encoding="utf-8") as _lf:
            _lf.write(f"\\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} ===\\n")
            _lf.write(f"Exit reason: {_exit_reason}\\n")
            if _exit_detail:
                _lf.write(f"Detail: {_exit_detail}\\n")
    except Exception:
        pass

    # Ekrana göster
    print("\\n" + "!" * 60, flush=True)
    print(f"[WATCHER DURDU] Sebep: {_exit_reason}", flush=True)
    if _exit_detail:
        print(_exit_detail, flush=True)
    print("!" * 60, flush=True)
    print("\\nLog dosyasi: watcher_crash.log", flush=True)
    print("Pencereyi kapatmak icin bu pencereye tiklayip ENTER tusuna basin.", flush=True)

    # Pencerenin kapanmasını engelle — sonsuz döngüde bekle
    # input() bazen Windows'ta hata verebiliyor, bu yüzden time.sleep ile bekliyoruz
    while True:
        try:
            input()
            break
        except (EOFError, KeyboardInterrupt):
            # input başarısızsa sonsuza kadar uyu — pencere açık kalır
            try:
                time.sleep(3600)
            except Exception:
                pass
`;
}