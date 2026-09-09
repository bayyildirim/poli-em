// Composed into watcher.py, so the download remains a single standalone script.
export default function getWatcherTransfers() {
  return `
from concurrent.futures import ThreadPoolExecutor, as_completed
_cache_lock = threading.Lock()


def wait_for_file_ready(file_path, max_wait=20):
    last_signature = None
    stable_count = 0
    deadline = time.monotonic() + max_wait
    while time.monotonic() < deadline:
        try:
            stats = os.stat(file_path)
            signature = (stats.st_size, stats.st_mtime_ns)
            if stats.st_size > 0 and signature == last_signature:
                stable_count += 1
                if stable_count >= 3:
                    with open(file_path, "rb") as handle:
                        if handle.read(1):
                            return True
            else:
                stable_count = 0
            last_signature = signature
        except OSError:
            stable_count = 0
            last_signature = None
        time.sleep(0.75)
    return False


def get_existing_file_names(file_names, branch_id=None):
    """Failed lookup is unknown, never an empty server: preserve cache and defer scan."""
    if not file_names:
        return set()
    names = list(dict.fromkeys(str(n).strip() for n in file_names if n))
    existing = set()
    for index in range(0, len(names), 1500):
        payload = {"file_names": names[index:index + 1500]}
        if branch_id:
            payload["branch_id"] = branch_id
        for attempt in range(2):
            try:
                response = requests.post(GET_EXISTING_FILES_URL, json=payload,
                    headers={"X-Watcher-Token": CONFIG["agent_token"]}, timeout=(10, 60))
                response.raise_for_status()
                data = response.json()
                matches = data.get("existing_file_names")
                if not isinstance(matches, list):
                    raise ValueError("Dosya kontrol yanıtı geçersiz")
                existing.update(norm_match_name(name) for name in matches)
                break
            except (requests.exceptions.RequestException, ValueError) as error:
                status = getattr(getattr(error, "response", None), "status_code", None)
                if attempt == 1 or (status and status not in (429, 500, 502, 503, 504)):
                    raise RuntimeError("Sunucu dosya kontrolü tamamlanamadı; cache korunuyor, sonraki taramada tekrar denenecek") from error
                time.sleep(2)
    return existing


def create_policy_record(upload_data):
    """Only a confirmed record or an explicit duplicate confirmation is success."""
    payload = {key: upload_data.get(key) for key in (
        "file_url", "branch_id", "branch_name", "file_name", "folder_path", "uploaded_by", "extracted_data")}
    try:
        throttle_upload_request()
        response = requests.post(CREATE_URL, json=payload,
            headers={"X-Watcher-Token": CONFIG["agent_token"]}, timeout=(10, 60))
        response.raise_for_status()
        result = response.json()
        if result.get("blocked"):
            print("[BEKLİYOR] Otomatik kayıt kapalı; yükleme bilgisi korunuyor.", flush=True)
            return False
        return result.get("success") is True and bool(result.get("record_id") or result.get("skipped"))
    except (requests.exceptions.RequestException, ValueError) as error:
        print(f"[WARN] Kayıt onaylanmadı: {error}", flush=True)
        return False


def upload_pdf_file(file_path, branch_id, branch_name="", expected_signature=None):
    file_path = str(Path(file_path).resolve())
    upload_name = to_upper_pdf_name(file_path)
    folder = str(Path(file_path).parent)
    label = f"[{branch_name or branch_id} | {os.path.basename(folder)}] {upload_name}"
    try:
        if not wait_for_file_ready(file_path):
            mark_failed_file(file_path, branch_id, "file_not_ready")
            print(f"{YELLOW}[BEKLİYOR] {label} — dosya okunmaya hazır değil{RESET}", flush=True)
            return None
        signature = get_file_signature(file_path)
        if expected_signature is not None and signature != expected_signature:
            mark_failed_file(file_path, branch_id, "file_changed")
            return None
        current, total = increment_upload_progress()
        print(f"{YELLOW}[YÜKLEME {current}/{total}] {label}{RESET}", flush=True)
        upload_data = recall_upload(file_path, signature, branch_id)
        started = time.monotonic()
        if upload_data is None:
            # Upload and OCR read the same immutable local copy of the cloud file.
            with tempfile.TemporaryDirectory(prefix="watcher-") as directory:
                snapshot = os.path.join(directory, upload_name)
                shutil.copyfile(file_path, snapshot)
                if get_file_signature(file_path) != signature or os.path.getsize(snapshot) != signature["size"]:
                    mark_failed_file(file_path, branch_id, "file_changed_during_read")
                    return None
                validate_pdf_snapshot(snapshot)
                for attempt in range(2):
                    try:
                        throttle_upload_request()
                        with open(snapshot, "rb") as handle:
                            response = requests.post(PUSH_URL,
                                data={"branch_id": branch_id, "folder_path": folder},
                                files={"file": (upload_name, handle, "application/pdf")},
                                headers={"X-Watcher-Token": CONFIG["agent_token"]}, timeout=(10, 90))
                        response.raise_for_status()
                        upload_data = response.json()
                        break
                    except requests.exceptions.RequestException as error:
                        status = getattr(getattr(error, "response", None), "status_code", None)
                        if attempt == 1 or (status and status not in (429, 500, 502, 503, 504)):
                            raise
                        time.sleep(2)
                if not upload_data.get("file_url"):
                    raise ValueError("Yükleme yanıtında dosya bağlantısı yok")
                # Save the receipt before OCR/create so retries reuse the uploaded PDF.
                remember_upload(file_path, signature, upload_data)
                text = extract_pdf_text_with_ocr(snapshot)
                if text:
                    upload_data["extracted_data"] = extract_fields_with_regex(text, upload_name)
                remember_upload(file_path, signature, upload_data)
        if get_file_signature(file_path) != signature:
            mark_failed_file(file_path, branch_id, "file_changed_before_create")
            return None
        if not create_policy_record(upload_data):
            mark_failed_file(file_path, branch_id, "create_failed")
            print(f"{YELLOW}[KAYIT BEKLİYOR] {label} — PDF tekrar yüklenmeden kayıt yeniden denenecek{RESET}", flush=True)
            return False
        forget_upload(file_path)
        clear_failed_file(file_path)
        record_upload_timing(time.monotonic() - started)
        print(f"{GREEN}[✓] {label} — sunucu kaydı onaylandı{RESET}", flush=True)
        return True
    except Exception as error:
        mark_failed_file(file_path, branch_id, str(error))
        print(f"{RED}[✗] {label} — {error}{RESET}", flush=True)
        return False
`;
}