import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Download, Copy, Check, Terminal, FolderOpen, Key, Link, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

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
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState(null);

  useEffect(() => {
    base44.entities.Branch.list().then(b => {
      setBranches(b);
      const pelinBranch = b.find(br => br.id === '69c2d57b9bec06e14de5cfc2');
      setSelectedBranch(pelinBranch || b[0]);
    });
  }, []);

  const downloadScript = () => {
    window.open('/watcher.py', '_blank');
  };

  const configExample = selectedBranch ? `CONFIG = {
    "api_url": "https://api.base44.com/api/apps/APP_ID/functions/pushPdf",
    "agent_token": "buraya-agent-secret-token-yazin",

    "watched_folders": [
        {
            "path": r"${selectedBranch.folder_path || 'C:\\Policeler\\' + selectedBranch.name}",
            "branch_id": "${selectedBranch.id}",
            "label": "${selectedBranch.name}"
        },
    ]
}` : 'Şube yükleniyor...';

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Otomatik Klasör İzleme</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Bilgisayarınızdaki klasörleri izleyip yeni PDF'leri otomatik sisteme gönderen scripti kurun
        </p>
      </div>

      <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
        <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-amber-800">
          <p className="font-medium mb-1">Nasıl çalışır?</p>
          <p>Script bilgisayarınızda arka planda çalışır. Belirlediğiniz klasöre yeni bir PDF dosyası eklendiğinde otomatik olarak bu sisteme yükler ve veri çıkarma işlemini başlatır.</p>
        </div>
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

          <Step number="2" title="Gerekli Kütüphaneyi Yükleyin">
            <CodeBlock code="pip install watchdog requests" />
          </Step>

          <Step number="3" title="Scripti İndirin">
            <Button onClick={downloadScript} className="gap-2">
              <Download className="w-4 h-4" />
              watcher.py İndir
            </Button>
          </Step>

          <Step number="4" title="Script İçindeki CONFIG Bölümünü Düzenleyin">
            <div className="space-y-4 text-sm text-muted-foreground">
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
                <Link className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-foreground">api_url</p>
                  <p>Dashboard → Code → Functions → pushPdf → URL kopyalayın</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
                <Key className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-foreground">agent_token</p>
                  <p>Dashboard → Settings → Secrets → AGENT_SECRET_TOKEN değerini kopyalayın</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
                <FolderOpen className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-foreground">watched_folders</p>
                  <p>Aşağıdaki örnek config'i kopyalayın. Script otomatik olarak PDF'den şirket ve poliçe türünü belirler.</p>
                </div>
              </div>
            </div>
          </Step>

          <Step number="5" title="Örnek CONFIG">
            <CodeBlock code={configExample} language="python" />
          </Step>

          <Step number="6" title="Scripti Başlatın">
            <CodeBlock code="python watcher.py" />
            <p className="text-sm text-muted-foreground mt-2">
              Script çalışırken belirlediğiniz klasöre PDF attığınızda otomatik işlenecektir.
              Bilgisayar başında otomatik başlaması için Windows Görev Zamanlayıcısı'na ekleyebilirsiniz.
            </p>
          </Step>

        </CardContent>
      </Card>

      {/* Branch Reference */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Şube Bilgileri</CardTitle>
        </CardHeader>
        <CardContent>
          {selectedBranch && (
            <div className="p-3 bg-muted/30 rounded-lg text-sm">
              <p className="font-medium">{selectedBranch.name}</p>
              <p className="text-xs text-muted-foreground mt-1">ID: <code className="text-xs bg-background px-2 py-0.5 rounded">{selectedBranch.id}</code></p>
              {selectedBranch.folder_path && (
                <p className="text-xs text-muted-foreground mt-1">Klasör: <code className="text-xs bg-background px-2 py-0.5 rounded">{selectedBranch.folder_path}</code></p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}