import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { currentPeriod, defaultReconciliationPeriod, parseFolderMetadata, toPeriod } from '@/lib/reconciliationUtils';
import { ArrowRight, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import ImportCard from '@/components/reconciliation/ImportCard';
import MonthlyFileArchive from '@/components/reconciliation/MonthlyFileArchive';
import BankCompanyMonthlyTable from '@/components/reconciliation/BankCompanyMonthlyTable';

export default function SingleSourceUploadPage({
  source,
  title,
  description,
  icon,
  embedded = false,
  initialPeriod,
  onSwitchToTable,
}) {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(() => initialPeriod || defaultReconciliationPeriod());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [progress, setProgress] = useState({ active: false, percent: 0, label: '' });
  const [batches, setBatches] = useState([]);

  const [year, month] = (period || '').split('-');
  const years = useMemo(() => {
    const thisYear = Number(currentPeriod().slice(0, 4));
    return [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  }, []);

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => base44.entities.Company.list(),
  });

  const { data: archiveFiles = [] } = useQuery({
    queryKey: ['reconciliationFiles'],
    queryFn: () => base44.entities.ReconciliationFile.filter({}, '-period', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const warnings = useMemo(() => {
    return archiveFiles
      .filter(f => (!source || f.source === source) && String(f.period || '').startsWith(`${year}-`))
      .map(f => {
        const internalPeriod = toPeriod(f.extracted_table?.headers?.period_text);
        const mismatch = internalPeriod && f.period && internalPeriod !== f.period
          ? `Dosya adındaki ay (${f.period}) ile belge içindeki dönem (${f.extracted_table?.headers?.period_text || internalPeriod}) aynı değil`
          : null;
        if (f.status === 'failed' || mismatch) {
          return {
            id: f.id,
            company_name: f.company_name,
            file_name: f.file_name,
            period: f.period,
            error: f.error || mismatch || 'Belge okunamadı',
          };
        }
        return null;
      })
      .filter(Boolean);
  }, [archiveFiles, source, year]);

  const handleDeleteWarning = async (warningItem) => {
    if (!warningItem?.id) return;
    await base44.entities.ReconciliationFile.delete(warningItem.id);
    queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
    toast.success(`${warningItem.company_name ? `${warningItem.company_name} - ` : ''}${warningItem.file_name} hata kaydı silindi`);
  };

  const handleClearAllWarnings = async () => {
    if (!warnings.length) return;
    await Promise.all(warnings.map(w => base44.entities.ReconciliationFile.delete(w.id)));
    queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
    toast.success(`${warnings.length} hata kaydı silindi`);
  };

  const timersRef = useRef([]);
  const readQueueRef = useRef(Promise.resolve());
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  const snapshotAndHashFile = async (file) => {
    const folderPath = file.webkitRelativePath || file.relativePath || '';
    try {
      const buffer = await file.arrayBuffer();
      let contentHash = null;
      if (window.crypto?.subtle) {
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
        contentHash = Array.from(new Uint8Array(hashBuffer))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
      }
      const memoryFile = new File([buffer], file.name, {
        type: file.type || 'application/pdf',
        lastModified: file.lastModified || Date.now(),
      });
      return { file: memoryFile, fileName: file.name, folderPath, contentHash };
    } catch {
      return { file, fileName: file.name, folderPath, contentHash: null };
    }
  };

  const updateBatch = (batchId, updater) => {
    setBatches(prev =>
      prev.map(b => (b.id === batchId ? { ...b, ...(typeof updater === 'function' ? updater(b) : updater) } : b))
    );
  };

  const runCompanyBatch = async (batchId, batchTitle, rawFiles, fallbackPeriod) => {
    setBusy(true);
    const totalFiles = rawFiles.length;

    try {
      // 1. Dosyaları hemen belleğe al (sonradan başka klasör seçilse bile etkilenmesin)
      const preparedFiles = await Promise.all(rawFiles.map(snapshotAndHashFile));

      const cachedFiles = queryClient.getQueryData(['reconciliationFiles']);
      const existingArchiveFiles = Array.isArray(cachedFiles)
        ? cachedFiles.filter(f => f.source === source)
        : await base44.entities.ReconciliationFile.filter({ source }, '-created_date', 1000);

      const existingHashes = new Set(
        existingArchiveFiles
          .filter(f => f.status !== 'failed' && f.extracted_table?.content_hash)
          .map(f => `${f.period || ''}:${f.extracted_table.content_hash}`)
      );

      // 2. Dosyaları depolamaya yükle (anında başlar, ilerleme çubuğu %5 -> %50 arası ilerler)
      const uploaded = [];
      let skippedCount = 0;
      let firstDetectedPeriod = null;

      for (let i = 0; i < totalFiles; i++) {
        const item = preparedFiles[i];
        const meta = parseFolderMetadata(item.folderPath, item.fileName, companies, fallbackPeriod);
        if (meta.period && !firstDetectedPeriod) {
          firstDetectedPeriod = meta.period;
        }
        const itemPeriodKey = `${meta.period || fallbackPeriod}:${item.contentHash || ''}`;

        if (source === 'belge' && item.contentHash && existingHashes.has(itemPeriodKey)) {
          skippedCount += 1;
          const uploadPct = Math.round(((i + 1) / (totalFiles * 2)) * 100);
          updateBatch(batchId, {
            done: skippedCount,
            percent: uploadPct,
            label: `Atlandı (${i + 1}/${totalFiles}): ${item.fileName}`,
            subtext: `${skippedCount} mükerrer belge atlandı`,
          });
          continue;
        }
        if (item.contentHash) existingHashes.add(itemPeriodKey);

        updateBatch(batchId, {
          percent: Math.max(4, Math.round(((i + 0.3) / (totalFiles * 2)) * 100)),
          label: `Yükleniyor (${i + 1}/${totalFiles}): ${meta.company_name ? `${meta.company_name} · ` : ''}${item.fileName}`,
        });

        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: item.file });
        uploaded.push({
          file_uri,
          file_name: item.fileName,
          folder_path: item.folderPath,
          folder_period: meta.period || null,
          folder_company_name: meta.company_name || null,
          content_hash: item.contentHash,
        });

        const uploadPercent = Math.round(((i + 1) / (totalFiles * 2)) * 100);
        updateBatch(batchId, {
          percent: uploadPercent,
          label: `${uploaded.length}/${totalFiles - skippedCount} dosya yüklendi`,
          subtext: `Dosyalar hazırlandı, okuma aşamasına geçiliyor...`,
        });
      }

      if (uploaded.length === 0 && skippedCount > 0) {
        const msg = `Seçilen ${skippedCount} belge zaten yüklü olduğu için atlandı.`;
        updateBatch(batchId, {
          done: totalFiles,
          percent: 100,
          label: 'Tamamlandı (Zaten yüklü)',
          subtext: msg,
          status: 'done',
        });
        setResult(`${batchTitle}: ${msg}`);
        toast.info(`${batchTitle}: ${msg}`);
        return;
      }

      const effectivePeriod = firstDetectedPeriod || fallbackPeriod;

      // 3. Belgeleri sırayla oku (diğer şirket okuması varsa sıraya girer ama ilerlemede görünür)
      updateBatch(batchId, {
        percent: 50,
        label: `Okuma sırası bekleniyor (0/${uploaded.length})...`,
        subtext: `${uploaded.length} dosya yüklendi, tablolar çıkarılacak`,
      });

      await new Promise((resolve) => {
        readQueueRef.current = readQueueRef.current.then(async () => {
          try {
            let processedFiles = 0;
            let totalInserted = 0;
            const allErrors = [];
            const uploadCount = uploaded.length;

            for (let i = 0; i < uploadCount; i++) {
              const currentFile = uploaded[i];
              const pctBefore = Math.round(((uploadCount + processedFiles + 0.25) / (uploadCount * 2)) * 100);
              updateBatch(batchId, {
                done: processedFiles + skippedCount,
                percent: pctBefore,
                label: `Belge okunuyor (${i + 1}/${uploadCount}): ${currentFile.folder_company_name ? `${currentFile.folder_company_name} · ` : ''}${currentFile.file_name}`,
                subtext: `${processedFiles}/${uploadCount} belge işlendi, ${totalInserted} satır eklendi`,
              });

              try {
                const response = await base44.functions.invoke('importReconciliationFiles', {
                  source,
                  period: effectivePeriod,
                  files: [currentFile],
                });
                const summary = response?.data || {};
                totalInserted += Number(summary.inserted) || 0;
                if (summary.errors?.length) {
                  allErrors.push(...summary.errors);
                  summary.errors.forEach(err => toast.error(`${batchTitle} - ${err}`, { duration: 8000 }));
                }
                if (summary.skipped) skippedCount += Number(summary.skipped) || 0;
              } catch (error) {
                const errText = `${currentFile.file_name}: ${error?.message || 'işlem başarısız'}`;
                allErrors.push(errText);
                toast.error(`${batchTitle} - ${errText}`, { duration: 8000 });
              }

              processedFiles += 1;
              const pct = Math.round(((uploadCount + processedFiles) / (uploadCount * 2)) * 100);
              const failure = allErrors.length ? ` • ${allErrors.length} hatalı belge` : '';
              const skippedNote = skippedCount > 0 ? ` (${skippedCount} mükerrer atlandı)` : '';
              const subLine = `${processedFiles}/${uploadCount} belge işlendi, ${totalInserted} satır eklendi${skippedNote}${failure}`;

              updateBatch(batchId, {
                done: processedFiles + skippedCount,
                percent: pct,
                label: processedFiles === uploadCount
                  ? `Tamamlandı (${uploadCount}/${uploadCount})`
                  : `Belge okunuyor (${processedFiles}/${uploadCount}): ${currentFile.folder_company_name ? `${currentFile.folder_company_name} · ` : ''}${currentFile.file_name}`,
                subtext: subLine,
                errors: [...allErrors],
                status: processedFiles === uploadCount ? 'done' : 'running',
              });
              setResult(`${batchTitle}: ${subLine}`);

              queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', effectivePeriod] });
              queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
              queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
              queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
              queryClient.invalidateQueries({ queryKey: ['bankTransactionsForMatrix'] });
            }
          } finally {
            resolve();
          }
        });
      });
    } catch (error) {
      const errMsg = error?.message || 'bilinmeyen hata';
      updateBatch(batchId, {
        status: 'done',
        label: `Yükleme başarısız: ${errMsg}`,
      });
      setResult(`${batchTitle} başarısız: ${errMsg}`);
      toast.error(`${batchTitle} yüklenemedi: ${errMsg}`);
    } finally {
      setBatches(prev => {
        const stillRunning = prev.some(b => b.id !== batchId && b.status !== 'done');
        if (!stillRunning) setBusy(false);
        return prev;
      });
      const timer = setTimeout(() => {
        setBatches(prev => prev.filter(b => b.id !== batchId));
      }, 8000);
      timersRef.current.push(timer);
    }
  };

  const handleFiles = (files) => {
    const incoming = Array.from(files || []);
    if (incoming.length === 0) return;

    const firstFile = incoming[0];
    const firstPath = firstFile.webkitRelativePath || firstFile.relativePath || '';
    const firstMeta = parseFolderMetadata(firstPath, firstFile.name, companies, period);
    const folderRoot = firstPath ? firstPath.split('/')[0] : '';
    // Toplu seçimde birden fazla şirket klasörü olabilir; başlık tek şirketi göstermesin
    const batchCompanies = [...new Set(
      incoming
        .map(f => parseFolderMetadata(f.webkitRelativePath || f.relativePath || '', f.name, companies, period)?.company_name)
        .filter(Boolean)
    )];
    const batchTitle = batchCompanies.length > 1
      ? `${batchCompanies.length} Şirket · ${incoming.length} belge`
      : (batchCompanies[0] || firstMeta.company_name || folderRoot || (incoming.length === 1 ? firstFile.name : `${incoming.length} Belge`));
    const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    setBatches(prev => [
      ...prev,
      {
        id: batchId,
        title: batchTitle,
        total: incoming.length,
        done: 0,
        percent: 2,
        label: `0/${incoming.length} dosya yükleniyor...`,
        subtext: `${incoming.length} belge seçildi`,
        status: 'running',
      },
    ]);

    runCompanyBatch(batchId, batchTitle, incoming, period);
  };

  return (
    <div className={embedded ? 'space-y-4 md:space-y-6 w-full mx-auto overflow-x-hidden' : 'p-3 md:p-6 space-y-4 md:space-y-6 w-full mx-auto overflow-x-hidden'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg md:text-xl font-bold text-foreground">{title}</h2>
          <p className="text-xs md:text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Calendar className="w-4 h-4 text-muted-foreground" />
          <Select value={year} onValueChange={(y) => setPeriod(`${y}-${month}`)}>
            <SelectTrigger className="w-24 bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>

          {onSwitchToTable ? (
            <Button variant="outline" size="sm" className="gap-1.5 flex-1 sm:flex-none" onClick={onSwitchToTable}>
              Mutabakat Tablosu
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          ) : (
            <Button asChild variant="outline" size="sm" className="gap-1.5 flex-1 sm:flex-none">
              <Link to="/commission-reconciliation">
                Mutabakat Tablosu
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="max-w-xl">
        <ImportCard
          title={title}
          description={description}
          hint={source === 'belge'
            ? 'Klasör yapısı: Ay klasörü › Şirket adı › belge.pdf — ay ve şirket, klasör adlarından otomatik alınır'
            : 'Klasör veya dosya seçtiğinizde şirket ve ay bilgisi belgeden/klasörden otomatik alınır'}
          icon={icon}
          busy={busy}
          progress={progress}
          batches={batches}
          warnings={warnings}
          onDeleteWarning={handleDeleteWarning}
          onClearAllWarnings={handleClearAllWarnings}
          onFiles={handleFiles}
          result={result}
        />
      </div>

      {source === 'banka' && <BankCompanyMonthlyTable selectedYear={year} />}

      <MonthlyFileArchive selectedYear={year} source={source} />
    </div>
  );
}