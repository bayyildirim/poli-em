import { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, FileText, X, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';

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

export default function UploadModal({ branches, companies, policyTypes, user, onClose }) {
  const [branchId, setBranchId] = useState(user?.branch_id || '');
  const [companyId, setCompanyId] = useState('');
  const [policyTypeId, setPolicyTypeId] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [checking, setChecking] = useState(false);
  const fileRef = useRef();
  
  const selectedCompany = companies?.find(c => c.id === companyId);
  const availablePolicyTypes = policyTypeId ? [policyTypes?.find(pt => pt.id === policyTypeId)] : 
                               companyId ? policyTypes?.filter(pt => pt.company_id === companyId) : [];

  const selectedBranch = branches.find(b => b.id === branchId);

  // Admin VEYA Merkez personeli her şubeye yükleme yapabilir
  const canSelectBranch = user?.role === 'admin' ||
    (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';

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
    setChecking(true);
    try {
      const fileNamesSet = new Set(newFiles.map(f => f.name));
      const existingRecords = await withRateLimitRetry(async () => {
        // Batch kontrolü — yüklenecek dosyalar içinde olan kayıtları ara
        const records = await base44.entities.PolicyRecord.filter(
          { file_name: Array.from(fileNamesSet) },
          null,
          Math.min(newFiles.length, 1000)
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

      if (filtered.length > 0) {
        setFiles(prev => [...prev, ...filtered]);
      }
    } catch (err) {
      console.error('Kontrol hatası:', err);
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
    let done = 0;
    let skipped = 0;
    const errors = [];
    const CONCURRENCY_LIMIT = 2; // Daha güvenli olması için 2'şerli gruplar

    for (let i = 0; i < files.length; i += CONCURRENCY_LIMIT) {
      const batch = files.slice(i, i + CONCURRENCY_LIMIT);
      
      await Promise.all(batch.map(async (file) => {
        try {
          // Önce dosyanın zaten yüklü olup olmadığını kontrol et
          const existing = await withRateLimitRetry(() => base44.entities.PolicyRecord.filter({ file_name: file.name }));
          if (existing && existing.length > 0) {
            skipped++;
            return; // Dosya zaten var, atla
          }

          const { file_url } = await withRateLimitRetry(() => base44.integrations.Core.UploadFile({ file }));

          const recordData = {
            branch_id: branchId,
            branch_name: selectedBranch?.name,
            file_name: file.name,
            file_url,
            extraction_status: 'pending',
            uploaded_by: user?.email,
          };

          // Add company/policy type if selected, otherwise auto-detect
          if (companyId) recordData.company_id = companyId;
          if (companyId) recordData.company_name = selectedCompany?.name;
          if (policyTypeId) recordData.policy_type_id = policyTypeId;
          if (policyTypeId) {
            const pt = policyTypes?.find(p => p.id === policyTypeId);
            if (pt) recordData.policy_type_name = pt.name;
          }

          await withRateLimitRetry(() => base44.entities.PolicyRecord.create(recordData));
        } catch (e) {
          errors.push(`${file.name}: ${e.message}`);
        } finally {
          done++;
          setProgress(Math.round((done / files.length) * 100));
        }
      }));

      // Rate limit yememek için gruplar arasında biraz bekle
      if (i + CONCURRENCY_LIMIT < files.length) {
        await wait(1500);
      }
    }

    if (errors.length > 0) {
      toast.error(`${errors.length} dosya yüklenirken hata oluştu`);
      console.error("Yükleme hataları:", errors);
    }
    
    const successfullyUploaded = done - errors.length - skipped;
    if (successfullyUploaded > 0) {
      toast.success(`${successfullyUploaded} dosya başarıyla yüklendi ve işleme alındı`);
    }
    
    if (skipped > 0) {
      toast.info(`${skipped} dosya zaten sistemde bulunduğu için atlandı`);
    }
    
    setUploading(false);
    onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-xl w-[95vw] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-primary" />
            PDF Yükle
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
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

          <div>
            <Label className="text-sm font-medium mb-1.5 block">
              Şirket <span className="text-xs text-muted-foreground font-normal">(Opsiyonel — Otomatik algılanır)</span>
            </Label>
            <Select value={companyId || "none"} onValueChange={v => setCompanyId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="Otomatik Algıla" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Otomatik Algıla</SelectItem>
                {companies?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {companyId && (
            <div>
              <Label className="text-sm font-medium mb-1.5 block">
                Ana Tür <span className="text-xs text-muted-foreground font-normal">(Opsiyonel)</span>
              </Label>
              <Select value={policyTypeId || "none"} onValueChange={v => setPolicyTypeId(v === "none" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Otomatik Algıla" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Otomatik Algıla</SelectItem>
                  {availablePolicyTypes?.map(pt => pt && <SelectItem key={pt.id} value={pt.id}>{pt.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Drop Zone */}
          <div
            className={`border-2 border-dashed border-border rounded-xl p-6 text-center cursor-pointer transition-all ${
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
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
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

          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={onClose} disabled={uploading || checking}>İptal</Button>
            <Button onClick={handleUpload} disabled={uploading || checking || files.length === 0}>
              {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Upload className="w-4 h-4 mr-2" />}
              {files.length > 0 ? `${files.length} Yeni Dosya Yükle` : 'Yükle'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}