import { useState, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, FileText, X, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const errStr = String(error?.response?.data?.error || error?.response?.data?.message || error?.response?.data?.detail || error?.message || '').toLowerCase();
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

export default function UploadPanel({ branches, companies, policyTypes, user, onUploaded }) {
  const [branchId, setBranchId] = useState(user?.branch_id || user?.data?.branch_id || '');
  const [companyId] = useState('');
  const [policyTypeId] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [checking, setChecking] = useState(false);
  const [sigortali, setSigortali] = useState('');
  const [plaka, setPlaka] = useState('');
  const [documentType, setDocumentType] = useState('');
  const [zeyilType, setZeyilType] = useState('');
  const fileRef = useRef();

  const selectedCompany = companies?.find(c => c.id === companyId);
  const selectedBranch = branches.find(b => b.id === branchId);

  const isAdminOrMerkez = user?.role === 'admin' ||
    (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';
  const extraBranchIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
  const userBranchId = user?.branch_id || user?.data?.branch_id;
  // Admin/MERKEZ: tüm şubeler. Ek şubesi olanlar: kendi + ek şubeler. Diğerleri: yalnızca kendi şubesi.
  const allowedBranches = isAdminOrMerkez
    ? branches
    : branches.filter(b => b.id === userBranchId || extraBranchIds.includes(b.id));
  const canSelectBranch = isAdminOrMerkez || allowedBranches.length > 1;

  const handleFiles = async (e) => {
    const selected = Array.from(e.target.files).filter(f => f.type === 'application/pdf');
    await filterDuplicates(selected);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files).filter(f => f.type === 'application/pdf');
    await filterDuplicates(dropped);
  };

  const filterDuplicates = async (newFiles) => {
    if (newFiles.length === 0) return;
    setChecking(true);
    try {
      const fileNamesSet = new Set(newFiles.map(f => f.name));
      const existingRecords = await withRateLimitRetry(async () => {
        const records = await base44.entities.PolicyRecord.filter(
          { file_name: Array.from(fileNamesSet) }, null, Math.min(newFiles.length, 1000)
        ).catch(() => []);
        return new Set(records?.map(r => r.file_name) || []);
      });
      const filtered = newFiles.filter(f => !existingRecords.has(f.name));
      const duplicateCount = newFiles.length - filtered.length;
      if (filtered.length === 0) {
        toast.warning(`Seçilen ${newFiles.length} dosyanın tümü sistemde zaten var`);
      } else if (duplicateCount > 0) {
        toast.info(`${duplicateCount} dosya zaten var, ${filtered.length} yeni dosya eklendi`);
      }
      if (filtered.length > 0) setFiles(prev => [...prev, ...filtered]);
    } catch {
      toast.error('Dosya kontrol edilirken hata oluştu, yine de ekleniyor');
      setFiles(prev => [...prev, ...newFiles]);
    } finally {
      setChecking(false);
    }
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
    const CONCURRENCY_LIMIT = 2;

    for (let i = 0; i < files.length; i += CONCURRENCY_LIMIT) {
      const batch = files.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(batch.map(async (file) => {
        try {
          const existing = await withRateLimitRetry(() => base44.entities.PolicyRecord.filter({ file_name: file.name }));
          if (existing && existing.length > 0) { skipped++; return; }
          const { file_url } = await withRateLimitRetry(() => base44.integrations.Core.UploadFile({ file }));
          const manualExtracted = {};
          if (sigortali.trim()) manualExtracted.adi_soyadi = sigortali.trim();
          if (plaka.trim()) manualExtracted.plaka = plaka.trim().toLocaleUpperCase('tr-TR');
          await withRateLimitRetry(() => base44.entities.PolicyRecord.create({
            branch_id: branchId,
            branch_name: selectedBranch?.name,
            file_name: file.name,
            file_url,
            extraction_status: 'pending',
            uploaded_by: user?.email,
            ...(Object.keys(manualExtracted).length > 0 ? { extracted_data: manualExtracted } : {}),
            ...(documentType ? { document_type: documentType } : {}),
            ...(documentType === 'Zeyil' && zeyilType ? { zeyil_type: zeyilType } : {}),
          }));
        } catch (e) {
          errors.push(`${file.name}: ${e.message}`);
        } finally {
          done++;
          setProgress(Math.round((done / files.length) * 100));
        }
      }));
      if (i + CONCURRENCY_LIMIT < files.length) await wait(1500);
    }

    if (errors.length > 0) toast.error(`${errors.length} dosya yüklenirken hata oluştu`);
    const success = done - errors.length - skipped;
    if (success > 0) toast.success(`${success} dosya başarıyla yüklendi ve işleme alındı`);
    if (skipped > 0) toast.info(`${skipped} dosya zaten sistemde bulunduğu için atlandı`);

    setUploading(false);
    setFiles([]);
    setProgress(0);
    setSigortali('');
    setPlaka('');
    setDocumentType('');
    setZeyilType('');
    onUploaded?.();
  };

  return (
    <Card className="border border-primary/20 shadow-sm bg-primary/[0.03]">
      <CardContent className="p-4 md:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Upload className="w-5 h-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">PDF Yükle</h2>
        </div>

        {canSelectBranch ? (
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Poliçe Hangi Şubeye Kesildi?</Label>
            <Select value={branchId} onValueChange={setBranchId}>
              <SelectTrigger className="md:max-w-md">
                <SelectValue placeholder="Şube seçin" />
              </SelectTrigger>
              <SelectContent>
                {allowedBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="p-3 bg-muted/40 rounded-lg md:max-w-md">
            <p className="text-xs text-muted-foreground">Şube</p>
            <p className="font-medium">{selectedBranch?.name || 'Atanmamış'}</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Sigortalı (opsiyonel)</Label>
            <Input value={sigortali} onChange={e => setSigortali(e.target.value)} placeholder="Sigortalı adı soyadı" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Plaka (opsiyonel)</Label>
            <Input value={plaka} onChange={e => setPlaka(e.target.value)} placeholder="34ABC123" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Belge Türü (opsiyonel)</Label>
            <Select value={documentType} onValueChange={(v) => { setDocumentType(v); if (v !== 'Zeyil') setZeyilType(''); }}>
              <SelectTrigger>
                <SelectValue placeholder="Otomatik tespit" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Poliçe">Poliçe</SelectItem>
                <SelectItem value="Zeyil">Zeyil</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {documentType === 'Zeyil' && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Zeyil Türü (opsiyonel)</Label>
              <Select value={zeyilType} onValueChange={setZeyilType}>
                <SelectTrigger>
                  <SelectValue placeholder="Otomatik tespit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="plus">Artı Primli</SelectItem>
                  <SelectItem value="minus">Eksi Primli</SelectItem>
                  <SelectItem value="zero">Pirimsiz</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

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

        <div className="flex justify-end">
          <Button onClick={handleUpload} disabled={uploading || checking || files.length === 0} className="gap-2">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {files.length > 0 ? `${files.length} Dosya Yükle` : 'Yükle'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}