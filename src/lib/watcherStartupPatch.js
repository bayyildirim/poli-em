// Watcher betiği: izlenecek klasör bulunamadığında (ör. Yandex Disk henüz bağlı değil,
// yollar bu bilgisayarda yok) program sys.exit(1) ile kapanıyordu. Bu yama o bloğu,
// pencereyi açık tutan ve 60 saniyede bir kendini yeniden başlatan sürümle değiştirir.
// Aynı yama getWatcherUpdate fonksiyonunda da uygulanır (otomatik güncellemeler için);
// ikisini birlikte güncelleyin.
const FIND = `    if not watched_folders:
        print("\\n[ERROR] İzlenecek klasör bulunamadı.", flush=True)
        try:
            input("Çıkmak için Enter'a basın...")
        except (EOFError, KeyboardInterrupt):
            pass
        sys.exit(1)`;

const REPLACE = `    if not watched_folders:
        print("\\n[WARN] İzlenecek klasör bulunamadı. Watcher kapanmayacak; 60 saniye sonra yollar yeniden denenecek.", flush=True)
        print("       Şube ayarlarındaki klasör yollarının bu bilgisayarda gerçekten var olduğundan emin olun.", flush=True)
        sys.stdout.flush()
        time.sleep(60)
        os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve())])`;

export function applyWatcherStartupPatch(script) {
  if (!script || !script.includes(FIND)) return script;
  return script.replace(FIND, REPLACE);
}