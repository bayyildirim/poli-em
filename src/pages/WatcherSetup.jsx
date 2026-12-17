import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Download, Copy, Check, Terminal, FolderOpen, Key, Link, AlertCircle, RefreshCw, Loader2, Package } from 'lucide-react';
import { getWatcherScriptContent, WATCHER_VERSION } from '@/lib/watcherScript';
import { applyWatcherStartupPatch } from '@/lib/watcherStartupPatch';
import { buildWatcherPackageFiles } from '@/lib/watcherPackage';
import { createZipBlob } from '@/lib/zipBuilder';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import WatcherSyncProgress from '@/components/WatcherSyncProgress';
import DiskDuplicatesPanel from '@/components/watcher/DiskDuplicatesPanel';
import WorkingModeCard from '@/components/watcher/WorkingModeCard';

const Step = ({ number, title, children }) => (
  <div className="flex gap-4">
    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
      {number}
    </div>
    <div className="flex-1 pb-8 border-b border-border last:border-0">
      <h3 className="font-semibold mb-3">{title}</h3>
      {children}
    </div>
  </div>
);

const CodeBlock = ({ code, language = 'bash' }) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success('Kopyalandı');
  };
  return (
    <div className="relative group">
      <pre className="bg-gray-900 text-gray-100 rounded-lg p-4 text-sm overflow-x-auto font-mono">
        <code>{code}</code>
      </pre>
      <button
        onClick={copy}
        className="absolute top-2 right-2 p-1.5 rounded bg-gray-700 hover:bg-gray-600 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-gray-300" />}
      </button>
    </div>
  );
};

export default function WatcherSetup() {
  const [watcherVersion, setWatcherVersion] = useState(WATCHER_VERSION);
  const [versionLoading, setVersionLoading] = useState(true);

  const getSafeWatcherFileName = () => 'watcher.py';
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Yama yayınlanan içeriğe de uygulanır: betik değişikliği hash'e yansısın ve sürüm artsın.
  const publishWatcherScript = async (scriptContent = applyWatcherStartupPatch(getWatcherScriptContent())) => {
    const file = new File([applyWatcherStartupPatch(scriptContent)], 'watcher.py', { type: 'text/x-python' });
    const upload = await base44.integrations.Core.UploadFile({ file });
    return base44.functions.invoke('updateWatcherVersionIfChanged', { script_url: upload.file_url });
  };

  const [agentToken, setAgentToken] = useState('');

  useEffect(() => {
    let mounted = true;
    base44.auth.me().then(u => { if (mounted) setIsAdmin(u?.role === 'admin'); }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  // Token istemci paketine gömülmez: yalnızca admin oturumunda sunucudan alınır.
  useEffect(() => {
    let mounted = true;
    base44.functions.invoke('getWatcherConfig', {})
      .then(res => { if (mounted && res.data?.agent_token) setAgentToken(res.data.agent_token); })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    publishWatcherScript().then((res) => {
      const version = res.data?.new_version || res.data?.current_version;
      if (version) setWatcherVersion(version);
    }).catch(() => {});
  }, [isAdmin, getWatcherScriptContent]);

  // Sürüm artık sabit, localStorage kullanılmıyor

  useEffect(() => {
    let mounted = true;
    // Versiyonu ve şubeleri paralel yükle
    Promise.all([
      base44.entities.AppSettings.filter({ key: 'watcher_version' }).then(s => s?.[0]?.value || WATCHER_VERSION),
      base44.entities.Branch.list()
    ]).then(([version, b]) => {
      if (mounted) {
        setWatcherVersion(version);
        setVersionLoading(false);
        setBranches(b);
        const pelinBranch = b.find(br => br.id === '69c2d57b9bec06e14de5cfc2');
        setSelectedBranch(pelinBranch || b[0]);
      }
    }).catch(() => {
      if (mounted) {
        setVersionLoading(false);
        setBranches([]);
      }
    });
    return () => { mounted = false; };
  }, []);

  // İndirilecek watcher.py metnini hazırlar: ajan anahtarı gömülü, sürüm yerleşik.
  const buildReadyScript = async () => {
    let token = agentToken;
    if (!token) {
      try {
        const res = await base44.functions.invoke('getWatcherConfig', {});
        token = res.data?.agent_token || '';
        if (token) setAgentToken(token);
      } catch (e) {
        console.warn('Ajan anahtarı alınamadı:', e);
      }
    }
    if (!token) {
      toast.error('Ajan anahtarı alınamadı. Sayfayı yenileyip tekrar deneyin.');
      return null;
    }

    // 1) Script içeriğini al (placeholder'lı hali)
    let text = getWatcherScriptContent();

    // 2) Backend'e gönderip hash değişmişse versiyonu otomatik artır
    let version = watcherVersion;
    try {
      const res = await publishWatcherScript(text);
      const result = res.data;
      if (result.version_updated) {
        version = result.new_version;
        setWatcherVersion(version);
        toast.info(`Versiyon otomatik güncellendi: ${version}`);
      }
    } catch (e) {
      console.warn('Versiyon kontrolü yapılamadı, mevcut versiyon kullanılıyor:', e);
    }

    // 3) Placeholder'ı gerçek versiyonla değiştir, ajan anahtarını dosyaya göm
    text = text.replaceAll('__WATCHER_VERSION__', version);
    text = applyWatcherStartupPatch(text);
    text = text.replaceAll('"YONETICI_TOKENI"', JSON.stringify(token));
    return { text, version };
  };

  const downloadPackage = async () => {
    const ready = await buildReadyScript();
    if (!ready) return;
    const blob = createZipBlob(buildWatcherPackageFiles({ scriptText: ready.text, version: ready.version }));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PoliceVeri-Watcher-Kurulum-${ready.version}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Kurulum paketi indirildi (${ready.version})`);
  };

  const downloadScript = async () => {
    const fileName = getSafeWatcherFileName();
    const ready = await buildReadyScript();
    if (!ready) return;
    const { text, version } = ready;

    const blob = new Blob([text], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`${fileName} (${version}) indirildi`);
  };

  const handleSync = async () => {
    setSyncLoading(true);
    setSyncResult(null);
    try {
      const res = await base44.functions.invoke('reverseSyncOrphanFiles', {});
      setSyncResult(res.data);
      if (res.data.success) {
        toast.success(`Karşılaştırma tamamlandı: ${res.data.deleted}/${res.data.orphan_count} kayıt silindi`);
      }
    } catch (e) {
      toast.error('Karşılaştırma başarısız: ' + e.message);
    } finally {
      setSyncLoading(false);
    }
  };

  const configExample = `CONFIG = {
    "config_url": "https://pdf-pulse-track.base44.app/api/functions/getWatcherConfig",
    "agent_token": "${agentToken || 'YONETICI_TOKENI'}",
}
# Script tokeni otomatik query param ve header ile gönderir
PUSH_URL = "https://pdf-pulse-track.base44.app/api/functions/pushPdf"`;

  return (
    <div className="p-3 md:p-6 max-w-3xl mx-auto space-y-4 md:space-y-6">
      <div>
        <div className="flex items-center gap-2 md:gap-3 flex-wrap">
          <h1 className="text-lg md:text-2xl font-bold">Otomatik Klasör İzleme</h1>
          <Badge variant="secondary" className="text-[10px] md:text-xs">Son sürüm: {watcherVersion}</Badge>
        </div>
        <p className="text-muted-foreground text-xs md:text-sm mt-0.5 md:mt-1">
          Bilgisayarınızdaki klasörleri izleyip yeni PDF'leri otomatik sisteme gönderen scripti kurun
        </p>
      </div>

      <div className="flex items-start gap-3 p-4 bg-muted/40 border border-amber-200 rounded-xl">
        <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-amber-800">
          <p className="font-medium mb-1">Nasıl çalışır?</p>
          <p>Script bilgisayarınızda arka planda çalışır. Belirlediğiniz klasöre yeni bir PDF dosyası eklendiğinde otomatik olarak bu sisteme yükler ve veri çıkarma işlemini başlatır.</p>
          <div className="mt-3 p-3 bg-amber-100/50 rounded-lg">
            <p className="font-medium mb-1">💡 İpucu: Farklı Bilgisayarlarda Aynı Klasörü İzleme (Örn: Yandex Disk)</p>
            <p>Eğer klasör yolu her bilgisayarda kullanıcı adına göre değişiyorsa (örn: <code className="bg-amber-100 px-1 py-0.5 rounded">C:\Users\Ayse\YandexDisk\Poliçeler</code>), sisteme klasör yolu eklerken başına <code className="bg-amber-100 px-1 py-0.5 font-bold rounded">~\</code> ekleyin: <br/><code className="bg-amber-100 px-1 py-0.5 rounded">~\YandexDisk\Poliçeler</code><br/>Script, <code className="font-bold">~</code> işaretini otomatik olarak o anki bilgisayarın kullanıcısına göre (örn: C:\Users\Ali) dönüştürecektir.</p>
          </div>
        </div>
      </div>

      <Card className="border-0 shadow-sm bg-gradient-to-r from-primary/5 to-primary/10">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="w-4 h-4 text-primary" />
            Yeni bilgisayar kurulum paketi
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Yeni bir bilgisayarda hiçbir şey kurmadan başlamak için tek ZIP indirin. İçinde watcher betiği (ajan anahtarı gömülü), Python kütüphane listesi, kurulum / başlatma / açılışa ekleme / durdurma dosyaları ve kısa kullanım notu var.
          </p>
          <Button onClick={downloadPackage} className="gap-2">
            <Package className="w-4 h-4" />
            Kurulum paketini indir (ZIP)
          </Button>
          <p className="text-xs text-muted-foreground">
            ZIP'i bir klasöre çıkarıp önce <code className="bg-muted px-1 rounded">KURULUM.bat</code> (Python ve kütüphaneleri kurar), sonra <code className="bg-muted px-1 rounded">BASLAT.bat</code> dosyasına çift tıklayın.
          </p>
        </CardContent>
      </Card>

      {isAdmin && <WorkingModeCard />}

      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">Kurulum Adımları</h2>
        <Button 
          onClick={async () => {
            try {
              const settings = await base44.entities.AppSettings.filter({ key: 'watcher_version' });
              const dbVersion = settings?.[0]?.value || WATCHER_VERSION;
              setWatcherVersion(dbVersion);
              toast.success(`Watcher versiyonu: ${dbVersion}`);
            } catch (e) {
              toast.error('Versiyon kontrol hatası');
            }
          }}
          variant="outline"
          size="sm"
          className="gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          Değişiklikleri Kontrol Et
        </Button>
      </div>

      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Kurulum Adımları</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">

          <Step number="1" title="Python'u Kurun">
            <p className="text-sm text-muted-foreground mb-3">
              Python 3.8+ yüklü değilse <a href="https://python.org/downloads" target="_blank" rel="noreferrer" className="text-primary underline">python.org</a>'dan indirin.
            </p>
            <CodeBlock code="python --version" />
          </Step>

          <Step number="2" title="Gerekli Kütüphaneleri Yükleyin">
            <p className="text-sm text-muted-foreground mb-3">
              Temel kütüphaneler (zorunlu):
            </p>
            <CodeBlock code="pip install watchdog requests" />
            <p className="text-sm text-muted-foreground mt-4 mb-3">
              OCR kütüphaneleri (opsiyonel — taranmış PDF'ler için kredi tasarrufu sağlar):
            </p>
            <CodeBlock code="pip install easyocr PyMuPDF Pillow numpy" />
            <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
              <p className="text-sm text-emerald-800">
                <span className="font-medium">💡 Kredi Tasarrufu:</span> EasyOCR kuruluysa, watcher taranmış/fotokopi PDF'leri yerel olarak okur ve metni sunucuya gönderir. Böylece sistem vision LLM'e düşmez (her taranmış belgede ~13 kredi tasarrufu). Kurulu değilse sistem otomatik vision LLM kullanır, hiçbir şey bozulmaz.
              </p>
            </div>
          </Step>

          <Step number="3" title="Watcher Scriptini İndir">
            <div className="space-y-3">
              <Button onClick={downloadScript} className="gap-2">
                <Download className="w-4 h-4" />
                {watcherVersion} indir
              </Button>
              <p className="text-sm text-amber-700 bg-muted/40 border border-amber-200 rounded-lg px-3 py-2">
                               Bu sürümü bir kez indirip çalıştırın. Sonraki watcher güncellemeleri otomatik indirilir ve script kendini yeniden başlatır.
                             </p>
            </div>
          </Step>

          <Step number="4" title="Script İçindeki CONFIG Bölümünü Düzenleyin">
            <div className="space-y-4 text-sm text-muted-foreground">
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
                <Link className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-foreground">config_url</p>
                  <p>Dashboard → Code → Functions → getWatcherConfig → URL kopyalayın</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
                <Key className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-foreground">agent_token</p>
                  <p>
                    İndirdiğiniz dosyaya ajan anahtarı otomatik gömülür; ayrıca bir token dosyası oluşturmanıza gerek yok. Elle düzenleme yapmayın.
                  </p>
                </div>
              </div>
            </div>
          </Step>

          <Step number="5" title="Örnek CONFIG">
            <CodeBlock code={configExample} language="python" />
            <p className="text-sm text-muted-foreground mt-3">
              Script bu URL'den şubeleri ve klasörleri otomatik olarak çekecek. Artık script'i yeniden kurmanıza gerek yok - sadece uygulamadan şube veya klasör ekleyin/silin.
            </p>
          </Step>

          <Step number="6" title="Scripti Başlatın">
            <CodeBlock code={`cd %USERPROFILE%\\Desktop\npython watcher.py`} />
            <p className="text-sm text-muted-foreground mt-2">
              Önce masaüstündeki eski watcher.py dosyasını silin ya da üzerine yazın, sonra bu komutla yeni dosyayı çalıştırın.
              Script çalışırken belirlediğiniz klasöre PDF attığınızda otomatik işlenecektir.
            </p>

            <div className="mt-4 p-3 bg-muted/40 border border-blue-200 rounded-lg space-y-2">
              <p className="text-sm font-medium text-blue-900">💡 Konsol penceresi kapanıyor mu? Arka planda çalıştırın:</p>
              <p className="text-xs text-blue-800">
                Aşağıdaki .bat dosyasını indirip <code className="bg-blue-100 px-1 py-0.5 rounded">watcher.py</code> ile aynı klasöre koyun.
                Çift tıkladığınızda watcher pencere açmadan arka planda çalışacak — yanlışlıkla kapatma riski yok.
              </p>
              <Button
                onClick={() => {
                  const batContent = `@echo off\r\nREM Watcher'i kucultulmus bir pencerede calistirir, cokerse sebebini gosterir ve otomatik yeniden baslatir.\r\ncd /d "%~dp0"\r\nif not "%~1"=="loop" (\r\n  start "PoliceVeri Watcher" /min cmd /c "%~f0" loop\r\n  exit /b\r\n)\r\nREM Python komutunu bul: once "python", yoksa "py" launcher\r\nset "PYCMD="\r\nwhere python >nul 2>nul && set "PYCMD=python"\r\nif not defined PYCMD ( where py >nul 2>nul && set "PYCMD=py" )\r\nif not defined PYCMD (\r\n  echo ============================================================\r\n  echo  [HATA] Python bu bilgisayarda bulunamadi!\r\n  echo  Lutfen python.org adresinden Python 3 kurun ve kurulum sirasinda\r\n  echo  "Add Python to PATH" secenegini MUTLAKA isaretleyin.\r\n  echo ============================================================\r\n  timeout /t 30 /nobreak >nul\r\n  goto :eof\r\n)\r\n:watchloop\r\necho ============================================================\r\necho  PoliceVeri Watcher baslatiliyor - %date% %time% (%PYCMD%)\r\necho ============================================================\r\n%PYCMD% "%~dp0watcher.py"\r\necho.\r\necho [WATCHER DURDU] Cikis kodu: %errorlevel% - %date% %time%\r\necho 10 saniye icinde otomatik yeniden baslatilacak...\r\ntimeout /t 10 /nobreak >nul\r\ngoto watchloop\r\n`;
                  const blob = new Blob([batContent], { type: 'text/plain' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'start_watcher_background.bat';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  toast.success('start_watcher_background.bat indirildi');
                }}
                variant="outline"
                size="sm"
                className="gap-2"
              >
                <Download className="w-4 h-4" />
                start_watcher_background.bat indir
              </Button>
              <div className="pt-2 border-t border-blue-200">
                <p className="text-sm font-medium text-blue-900">Windows açıldığında otomatik başlat</p>
                <p className="text-xs text-blue-800 mt-1 mb-2">Bu dosyayı watcher.py ve başlangıç dosyasıyla aynı klasöre koyup bir kez çift tıklayın. Sonraki Windows oturumlarında watcher otomatik başlar.</p>
                <Button
                  onClick={() => {
                    const installContent = `@echo off\r\nset "STARTUP=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"\r\ncopy /Y "%~dp0start_watcher_background.bat" "%STARTUP%\\PoliçeVeri Watcher.bat" >nul\r\nif errorlevel 1 (\r\n  echo Baslangic kurulumu yapilamadi. Dosyalarin ayni klasorde oldugundan emin olun.\r\n) else (\r\n  echo Watcher Windows baslangicina eklendi.\r\n)\r\npause\r\n`;
                    const blob = new Blob([installContent], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'install_watcher_autostart.bat';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    toast.success('Windows başlangıç kurulum dosyası indirildi');
                  }}
                  variant="outline"
                  size="sm"
                  className="gap-2"
                >
                  <Download className="w-4 h-4" />
                  Windows açılışına ekle
                </Button>
              </div>
              <p className="text-[11px] text-blue-700 mt-1">
                Durdurmak için: Görev Yöneticisi → Detaylar → <code className="bg-blue-100 px-1 rounded">powershell.exe</code> → Görevi sonlandır
              </p>
            </div>
          </Step>

        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm bg-gradient-to-r from-blue-50 to-blue-100/50">
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Klasör Senkronizasyonu</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Watcher'ın diskten raporladığı listeyle sunucudaki kayıtları karşılaştırır. Diskte olmayan (yetim) kayıtları otomatik temizler. Doğru sonuç için watcher'ın en az bir kez başlangıç taramasını tamamlamış olması gerekir.
          </p>
          <div className="flex gap-2">
            <Button 
              onClick={handleSync} 
              disabled={syncLoading}
              className="gap-2"
            >
              {syncLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Karşılaştırılıyor...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Sunucu-Disk Karşılaştır ve Temizle
                </>
              )}
            </Button>
          </div>
          
          <WatcherSyncProgress syncResult={syncResult} isLoading={syncLoading} />
        </CardContent>
      </Card>

      <DiskDuplicatesPanel />

    </div>
  );
}