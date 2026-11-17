import { useState, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, FileText, X, Loader2, AlertCircle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import UploadResultSummary from '@/components/policies/UploadResultSummary';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
// pushPdf (watcher) ile aynı format: dosya adı büyük harfle saklanır
const toUpperName = (name) => String(name || '').trim().toUpperCase();
// Harf duyarsız + Türkçe İ/I/ı eşitlemeli + uzantısız karşılaştırma anahtarı
const normNameKey = (name) => String(name || '').trim()
  .replace(/\.pdf$/i, '')
  .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
  .toLocaleLowerCase('tr-TR');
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
  // Ana şube yoksa ama tek bir ek şube varsa onu varsayılan seç
  const initialBranchId = (() => {
    const main = user?.branch_id || user?.data?.branch_id || '';
    if (main) return main;
    const extras = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
    return extras.length === 1 ? extras[0] : '';
  })();
  const [branchId, setBranchId] = useState(initialBranchId);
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
  const [duplicateFiles, setDuplicateFiles] = useState([]);
  const [dupDialog, setDupDialog] = useState(null); // { dupNames: [], filtered: [] }
  const [confirmDialog, setConfirmDialog] = useState(null); // { filesToUpload: [] }
  const [uploadResult, setUploadResult] = useState(null); // yükleme sonrası kalıcı özet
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
    if (!branchId) {
      toast.error('⚠️ Önce şube seçin', { description: 'Dosya eklemeden önce poliçenin kesildiği şubeyi seçmelisiniz.', duration: 6000 });
      e.target.value = '';
      return;
    }
    const selected = Array.from(e.target.files).filter(f => f.type === 'application/pdf');
    await filterDuplicates(selected);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    if (!branchId) {
      toast.error('⚠️ Önce şube seçin', { description: 'Dosya eklemeden önce poliçenin kesildiği şubeyi seçmelisiniz.', duration: 6000 });
      return;
    }
    const dropped = Array.from(e.dataTransfer.files).filter(f => f.type === 'application/pdf');
    await filterDuplicates(dropped);
  };

  const filterDuplicates = async (newFiles) => {
    if (newFiles.length === 0) return;
    setUploadResult(null);
    setChecking(true);
    try {
      // Seçilen şubedeki kayıtları çek, harf duyarsız (uzantı dahil) karşılaştır
      const existingKeys = await withRateLimitRetry(async () => {
        const records = await base44.entities.PolicyRecord.filter(
          { branch_id: branchId }, null, 5000
        ).catch(() => []);
        return new Set((records || []).map(r => normNameKey(r.file_name)));
      });
      const filtered = newFiles.filter(f => !existingKeys.has(normNameKey(f.name)));
      const dupNames = newFiles.filter(f => existingKeys.has(normNameKey(f.name))).map(f => f.name);

      // Mükerrer varsa: kullanıcıya sor (atlanacak/silinecek), Tamam'a basınca devam et
      if (dupNames.length > 0) {
        setDupDialog({ dupNames, filtered });
        return;
      }

      if (filtered.length > 0) {
        setFiles(prev => [...prev, ...filtered]);
        startUpload(filtered);
      }
    } catch {
      toast.error('Dosya kontrol edilirken hata oluştu, yine de ekleniyor');
      setFiles(prev => [...prev, ...newFiles]);
      startUpload(newFiles);
    } finally {
      setChecking(false);
    }
  };

  const confirmDuplicates = () => {
    const { dupNames, filtered } = dupDialog || {};
    setDupDialog(null);
    if (dupNames?.length) {
      setDuplicateFiles(prev => Array.from(new Set([...prev, ...dupNames])));
    }
    if (filtered?.length > 0) {
      setFiles(prev => [...prev, ...filtered]);
      startUpload(filtered);
    }
  };

  // Şube seçebilen kullanıcılara yüklemeden önce "şu şubeye kaydedilecek" onayı göster
  const startUpload = (filesToUpload) => {
    if (canSelectBranch) {
      setConfirmDialog({ filesToUpload });
      return;
    }
    handleUpload(filesToUpload);
  };

  const confirmUpload = () => {
    const list = confirmDialog?.filesToUpload;
    setConfirmDialog(null);
    if (list?.length > 0) handleUpload(list);
  };

  const handleUpload = async (filesToUpload) => {
    const uploadList = filesToUpload || files;
    if (!branchId || uploadList.length === 0) {
      toast.error('Lütfen şube seçin ve en az bir PDF seçin');
      return;
    }
    setUploading(true);
    setProgress(0);
    setUploadResult(null);
    let done = 0, skipped = 0;
    const errors = [];
    const createdIds = [];
    const addedNames = [];
    const skippedNames = [];
    const CONCURRENCY_LIMIT = 2;

    for (let i = 0; i < uploadList.length; i += CONCURRENCY_LIMIT) {
      const batch = uploadList.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(batch.map(async (file) => {
        try {
          // Harf duyarsız mükerrer kontrolü (uzantı .pdf/.PDF farkı dahil)
          const branchRecords = await withRateLimitRetry(() => base44.entities.PolicyRecord.filter({ branch_id: branchId }, null, 5000).catch(() => []));
          const fileKey = normNameKey(file.name);
          const existing = (branchRecords || []).filter(r => normNameKey(r.file_name) === fileKey);
          if (existing && existing.length > 0) {
            skipped++;
            skippedNames.push(file.name);
            setDuplicateFiles(prev => Array.from(new Set([...prev, file.name])));
            return;
          }
          const { file_url } = await withRateLimitRetry(() => base44.integrations.Core.UploadFile({ file }));
          const manualExtracted = {};
          if (sigortali.trim()) manualExtracted.adi_soyadi = sigortali.trim();
          if (plaka.trim()) manualExtracted.plaka = plaka.trim().toLocaleUpperCase('tr-TR');
          // Dosya adının başındaki 3 haneli sayıdan sonra gelen harfe göre ekleyeni belirle (örn: 029Y -> Yağız)
          let fileUploadedBy = user?.email;
          const creatorMatch = String(file.name).match(/^\d{3}([YAEZ])/i);
          if (creatorMatch) {
            const ch = creatorMatch[1].toUpperCase();
            if (ch === 'Y') fileUploadedBy = 'yagiz@tsy.com.tr';
            else if (ch === 'A') fileUploadedBy = 'ahmet@tsy.com.tr';
            else if (ch === 'E') fileUploadedBy = 'erkan@tsy.com.tr';
            else if (ch === 'Z') fileUploadedBy = 'azra@tsy.com.tr';
          }
          const created = await withRateLimitRetry(() => base44.entities.PolicyRecord.create({
            branch_id: branchId,
            branch_name: selectedBranch?.name,
            file_name: toUpperName(file.name),
            file_url,
            extraction_status: 'pending',
            uploaded_by: fileUploadedBy,
            ...(Object.keys(manualExtracted).length > 0 ? { extracted_data: manualExtracted } : {}),
            ...(documentType ? { document_type: documentType } : {}),
            ...(documentType === 'Zeyil' && zeyilType ? { zeyil_type: zeyilType } : {}),
          }));
          if (created?.id) {
            createdIds.push(created.id);
            addedNames.push(toUpperName(file.name));
          }
        } catch (e) {
          errors.push(`${file.name}: ${e.message}`);
        } finally {
          done++;
          setProgress(Math.round((done / uploadList.length) * 100));
        }
      }));
      if (i + CONCURRENCY_LIMIT < uploadList.length) await wait(1500);
    }

    if (errors.length > 0) toast.error(`${errors.length} dosya yüklenirken hata oluştu`);
    const success = done - errors.length - skipped;
    if (success > 0) toast.success(`${success} dosya başarıyla yüklendi ve işleme alındı`);
    if (skipped > 0) toast.info(`${skipped} dosya zaten sistemde bulunduğu için atlandı`);

    // Kalıcı sonuç özeti (kullanıcı kapatana kadar ekranda kalır)
    setUploadResult({
      total: done,
      success,
      skipped,
      errors,
      branchName: selectedBranch?.name,
      addedNames,
      skippedNames,
      createdIds: [...createdIds],
    });

    // Yeni kayıtların veri çıkarma işlemini hemen arka planda (2'şerli) çalıştır ve bitince listeyi yenile
    if (createdIds.length > 0) {
      (async () => {
        for (let i = 0; i < createdIds.length; i += 2) {
          const pair = createdIds.slice(i, i + 2);
          await Promise.allSettled(
            pair.map((id) =>
              base44.functions.invoke('extractPdfData', {
                record_id: id,
                use_llm: false,
                force_extract: true,
              })
            )
          );
          onUploaded?.();
        }
      })();
    }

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
    <Card className="border border-primary/20 shadow-sm bg-card">
      <CardContent className="p-4 md:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Upload className="w-5 h-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">PDF Yükle</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-4 items-stretch">
          {/* SOL: şube seçimi + dosya listesi + yükle butonu */}
          <div className="flex flex-col gap-3">
            {canSelectBranch ? (
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">
                  Poliçe Hangi Şubeye Kesildi? <span className="text-red-500 font-semibold">*</span>
                </Label>
                <Select value={branchId} onValueChange={setBranchId}>
                  <SelectTrigger className={!branchId ? 'border-red-400 ring-1 ring-red-300 bg-muted/40' : ''}>
                    <SelectValue placeholder="Şube seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    {allowedBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {!branchId && (
                  <p className="text-xs text-red-600 font-medium mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    Yüklemeden önce şube seçimi zorunludur
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 bg-muted/40 border border-red-300 rounded-lg">
                <p className="text-xs text-red-600 font-semibold">Şube</p>
                <p className="font-bold text-red-700">{selectedBranch?.name || 'Atanmamış'}</p>
              </div>
            )}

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

            {(uploading || checking) && (
              <div className="space-y-1">
                <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary transition-all rounded-full" style={{ width: `${progress}%` }} />
                </div>
                <p className="text-xs text-muted-foreground text-center">
                  {checking ? 'Kontrol ediliyor...' : `Otomatik yükleniyor... ${progress}%`}
                </p>
              </div>
            )}

            {branchId && !uploading && !checking && (
              <p className="text-xs text-muted-foreground mt-auto flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-primary shrink-0" />
                Dosya seçtiğinizde otomatik olarak yüklenir
              </p>
            )}
          </div>

          {/* SAĞ: tüm yüksekliği kaplayan büyük drop alanı */}
          <div
            className={`border-[3px] border-dashed rounded-xl p-10 min-h-[280px] h-full flex flex-col items-center justify-center text-center transition-all ${
              !branchId
                ? 'border-red-400 bg-muted/40 cursor-not-allowed'
                : checking
                  ? 'border-primary bg-primary/10 cursor-pointer'
                  : 'border-primary bg-primary/5 hover:bg-primary/10 cursor-pointer'
            }`}
            onDrop={handleDrop}
            onDragOver={e => e.preventDefault()}
            onClick={() => {
              if (!branchId) {
                toast.error('⚠️ Önce şube seçin', { description: 'Dosya eklemeden önce poliçenin kesildiği şubeyi seçmelisiniz.', duration: 6000 });
                return;
              }
              !checking && fileRef.current?.click();
            }}
          >
            {!branchId ? (
              <>
                <AlertCircle className="w-14 h-14 text-red-500 mx-auto mb-3" strokeWidth={2.25} />
                <p className="text-base font-semibold text-red-600">Önce şube seçin</p>
                <p className="text-sm text-red-500 mt-1">Yükleme yapabilmek için yukarıdan şube seçimi zorunludur</p>
              </>
            ) : checking ? (
              <>
                <Loader2 className="w-14 h-14 text-primary mx-auto mb-3 animate-spin" />
                <p className="text-base font-semibold text-foreground">Dosyalar kontrol ediliyor...</p>
              </>
            ) : (
              <>
                <Upload className="w-14 h-14 text-primary mx-auto mb-3" strokeWidth={2.25} />
                <p className="text-base font-semibold text-foreground">PDF dosyaları sürükleyip bırakın; veya tıklayarak seçin</p>
              </>
            )}
            <input ref={fileRef} type="file" accept=".pdf" multiple hidden onChange={handleFiles} disabled={checking} />
          </div>
        </div>

        {uploadResult && (
          <UploadResultSummary result={uploadResult} onClose={() => setUploadResult(null)} />
        )}
      </CardContent>

      <AlertDialog open={!!confirmDialog} onOpenChange={(open) => { if (!open) setConfirmDialog(null); }}>
        <AlertDialogContent className="border-4 border-blue-500">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-blue-700">
              <AlertCircle className="w-6 h-6 shrink-0" strokeWidth={2.5} />
              Şube Onayı
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm text-slate-600">
                <p className="mb-2">
                  {confirmDialog?.filesToUpload?.length} dosya aşağıdaki şubeye kaydedilecek:
                </p>
                <p className="text-lg font-bold text-blue-700 bg-muted/40 rounded-lg px-3 py-2 border border-blue-200 text-center">
                  {selectedBranch?.name || '—'}
                </p>
                <p className="text-amber-700 font-medium mt-2">
                  Doğru şubeyi seçtiğinizden emin olun. Yanlışsa iptal edip şubeyi değiştirin.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { setConfirmDialog(null); setFiles([]); }}>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={confirmUpload} className="bg-blue-600 hover:bg-blue-700">
              Evet, Bu Şubeye Kaydet
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!dupDialog} onOpenChange={(open) => { if (!open) setDupDialog(null); }}>
        <AlertDialogContent className="border-4 border-red-500">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700">
              <AlertCircle className="w-6 h-6 shrink-0" strokeWidth={2.5} />
              🚫 {dupDialog?.dupNames?.length} Mükerrer Dosya Tespit Edildi
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm text-slate-600">
                <p className="font-semibold text-red-600 mb-2">
                  Aşağıdaki dosyalar sistemde zaten kayıtlı. Bu dosyalar atlanacak (yüklenmeyecek):
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto my-2">
                  {dupDialog?.dupNames?.map((name, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm font-medium text-red-900 bg-muted/40 rounded-lg px-3 py-2 border border-red-200">
                      <FileText className="w-4 h-4 shrink-0 text-red-500" />
                      <span className="truncate" title={name}>{name}</span>
                    </div>
                  ))}
                </div>
                {dupDialog?.filtered?.length > 0 && (
                  <p className="text-emerald-700 font-medium mt-2">
                    ✓ {dupDialog.filtered.length} yeni dosya yüklenecek.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={confirmDuplicates} className="bg-red-600 hover:bg-red-700">
              Tamam, Anladım
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}