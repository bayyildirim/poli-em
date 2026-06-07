import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Upload, FileText, X, Loader2, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const errStr = String(error?.response?.data?.error || error?.message || '').toLowerCase();
  return errStr.includes('rate limit') || error?.response?.status === 429;
};
const withRateLimitRetry = async (operation) => {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === 7) throw error;
      await wait(2000 * (attempt + 1));
    }
  }
  throw lastError;
};

export default function UploadPolicy() {
  const [user, setUser] = useState(null);
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [checking, setChecking] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    let mounted = true;
    Promise.all([
      base44.auth.me(),
      base44.entities.Branch.list(null, 1000),
    ]).then(([u, b]) => {
      if (!mounted) return;
      setUser(u);
      setBranches(b);
      if (u?.branch_id || u?.data?.branch_id) setBranchId(u.branch_id || u.data.branch_id);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  const selectedBranch = branches.find(b => b.id === branchId);
  const canSelectBranch = user?.role === 'admin' ||
    (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';

  const filterDuplicates = async (newFiles) => {
    if (newFiles.length === 0) return;
    setChecking(true);
    try {
      const fileNamesSet = new Set(newFiles.map(f => f.name));
      const existing = await withRateLimitRetry(async () => {
        const records = await base44.entities.PolicyRecord.filter(
          { file_name: Array.from(fileNamesSet) }, null, Math.min(newFiles.length, 1000)
        ).catch(() => []);
        return new Set(records?.map(r => r.file_name) || []);
      });
      const filtered = newFiles.filter(f => !existing.has(f.name));
      const dupCount = newFiles.length - filtered.length;
      if (filtered.length === 0) {
        toast.warning(`Seçilen ${newFiles.length} dosyanın tümü sistemde zaten var`);
      } else if (dupCount > 0) {
        toast.info(`${dupCount} dosya zaten var, ${filtered.length} yeni dosya eklendi`);
      }
      if (filtered.length > 0) setFiles(prev => [...prev, ...filtered]);
    } catch {
      toast.error('Dosya kontrol edilirken hata oluştu, yine de ekleniyor');
      setFiles(prev => [...prev, ...newFiles]);
    } finally {
      setChecking(false);
    }
  };

  const handleFiles = async (e) => {
    const selected = Array.from(e.target.files).filter(f => f.type === 'application/pdf');
    await filterDuplicates(selected);
  };
  const handleDrop = async (e) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files).filter(f => f.type === 'application/pdf');
    await filterDuplicates(dropped);
  };

  const handleUpload = async () => {
    if (!branchId || files.length === 0) {
      toast.error('Lütfen şube seçin ve en az bir PDF seçin');
      return;
    }
    setUploading(true);
    setProgress(0);
    let done = 0, skipped = 0;
    const errors = [];
    const CONCURRENCY = 2;

    for (let i = 0; i < files.length; i += CONCURRENCY) {
      const batch = files.slice(i, i + CONCURRENCY);
      await Promise.all(batch.map(async (file) => {
        try {
          const existing = await withRateLimitRetry(() => base44.entities.PolicyRecord.filter({ file_name: file.name }));
          if (existing && existing.length > 0) { skipped++; return; }
          const { file_url } = await withRateLimitRetry(() => base44.integrations.Core.UploadFile({ file }));
          await withRateLimitRetry(() => base44.entities.PolicyRecord.create({
            branch_id: branchId,
            branch_name: selectedBranch?.name,
            file_name: file.name,
            file_url,
            extraction_status: 'pending',
            uploaded_by: user?.email,
          }));
        } catch (e) {
          errors.push(`${file.name}: ${e.message}`);
        } finally {
          done++;
          setProgress(Math.round((done / files.length) * 100));
        }
      }));
      if (i + CONCURRENCY < files.length) await wait(1500);
    }

    if (errors.length > 0) toast.error(`${errors.length} dosya yüklenirken hata oluştu`);
    const success = done - errors.length - skipped;
    if (success > 0) toast.success(`${success} dosya başarıyla yüklendi ve işleme alındı`);
    if (skipped > 0) toast.info(`${skipped} dosya zaten sistemde bulunduğu için atlandı`);

    setUploading(false);
    setFiles([]);
    setProgress(0);
  };

  return (
    <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-4">
      <div>
        <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
          <Upload className="w-6 h-6 text-primary" /> Poliçe Yükle
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          PDF poliçelerinizi buradan sisteme yükleyebilirsiniz. Şirket ve tür otomatik algılanır.
        </p>
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-4 md:p-6 space-y-4">
          {canSelectBranch ? (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Poliçe Hangi Şubeye Kesildi?</Label>
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger>
                  <SelectValue placeholder="Şube seçin" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="p-3 bg-muted/40 rounded-lg">
              <p className="text-xs text-muted-foreground">Şube</p>
              <p className="font-medium">{selectedBranch?.name || 'Atanmamış'}</p>
            </div>
          )}

          <div
            className={`border-2 border-dashed border-border rounded-xl p-8 text-center cursor-pointer transition-all ${
              checking ? 'border-primary/50 bg-primary/5' : 'hover:border-primary/50 hover:bg-primary/5'
            }`}
            onDrop={handleDrop}
            onDragOver={e => e.preventDefault()}
            onClick={() => !checking && fileRef.current?.click()}
          >
            {checking ? (
              <>
                <Loader2 className="w-8 h-8 text-primary mx-auto mb-2 animate-spin" />
                <p className="text-sm font-medium">Dosyalar kontrol ediliyor...</p>
              </>
            ) : (
              <>
                <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm font-medium">PDF dosyaları sürükleyip bırakın</p>
                <p className="text-xs text-muted-foreground mt-1">veya tıklayarak seçin</p>
              </>
            )}
            <input ref={fileRef} type="file" accept=".pdf" multiple hidden onChange={handleFiles} disabled={checking} />
          </div>

          {files.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {files.map((f, i) => (
                <div key={i} className="flex items-center gap-2 p-2 bg-muted/40 rounded-lg text-sm">
                  <FileText className="w-4 h-4 text-primary shrink-0" />
                  <span className="flex-1 truncate">{f.name}</span>
                  <button onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))}>
                    <X className="w-4 h-4 text-muted-foreground hover:text-red-500" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {uploading && (
            <div className="space-y-1">
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-primary transition-all rounded-full" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-xs text-muted-foreground text-center">Yükleniyor... {progress}%</p>
            </div>
          )}

          <Button onClick={handleUpload} disabled={uploading || checking || files.length === 0} className="w-full">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Upload className="w-4 h-4 mr-2" />}
            {files.length > 0 ? `${files.length} Dosya Yükle` : 'Yükle'}
          </Button>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
        <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <p>Yüklediğiniz poliçeler otomatik olarak işlenir ve "Poliçe Analiz" sayfasında görüntülenir.</p>
      </div>
    </div>
  );
}