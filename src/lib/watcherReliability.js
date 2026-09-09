// Embedded in the downloaded standalone watcher; no additional Python file is needed.
export default function getWatcherReliability() {
  return `
from functools import wraps
import shutil
import tempfile

_state_lock = threading.RLock()
_pipeline_lock = threading.RLock()
_ocr_lock = threading.RLock()
PENDING_UPLOAD_FILE = Path(__file__).with_name("watcher_pending_uploads.json")


def _serialized(lock, reset_bulk=False):
    def decorate(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            global _bulk_upload_mode
            with lock:
                try:
                    return function(*args, **kwargs)
                finally:
                    if reset_bulk:
                        _bulk_upload_mode = False
        return wrapped
    return decorate


@_serialized(_state_lock)
def remember_upload(file_path, signature, upload_data):
    pending = load_json_file(PENDING_UPLOAD_FILE)
    pending[file_path] = {"signature": signature, "upload_data": upload_data}
    save_json_file(PENDING_UPLOAD_FILE, pending)


@_serialized(_state_lock)
def recall_upload(file_path, signature, branch_id):
    entry = load_json_file(PENDING_UPLOAD_FILE).get(file_path, {})
    data = entry.get("upload_data", {})
    if entry.get("signature") == signature and data.get("branch_id") == branch_id:
        return dict(data)
    return None


@_serialized(_state_lock)
def forget_upload(file_path):
    pending = load_json_file(PENDING_UPLOAD_FILE)
    if file_path in pending:
        del pending[file_path]
        save_json_file(PENDING_UPLOAD_FILE, pending)


def validate_pdf_snapshot(file_path):
    # Structural checks catch empty, partial and non-PDF downloads without an OCR dependency.
    size = os.path.getsize(file_path)
    with open(file_path, "rb") as handle:
        header = handle.read(1024)
        handle.seek(max(0, size - 4096))
        tail = handle.read()
    if b"%PDF-" not in header or b"%%EOF" not in tail:
        raise ValueError("PDF eksik veya geçersiz; indirme/senkronizasyon tamamlanmamış olabilir")
`;
}