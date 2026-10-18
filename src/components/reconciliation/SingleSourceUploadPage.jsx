import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { currentPeriod, MONTHS, parseFolderMetadata, periodLabel } from '@/lib/reconciliationUtils';
import { ArrowRight, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import ImportCard from '@/components/reconciliation/ImportCard';
import MonthlyFileArchive from '@/components/reconciliation/MonthlyFileArchive';
import BankCompanyMonthlyTable from '@/components/reconciliation/BankCompanyMonthlyTable';

export default function SingleSourceUploadPage({ source, title, description, icon }) {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(currentPeriod());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [progress, setProgress] = useState({ active: false, percent: 0, label: '' });

  const [year, month] = (period || '').split('-');
  const years = useMemo(() => {
    const thisYear = Number(currentPeriod().slice(0, 4));
    return [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  }, []);

  const timersRef = useRef([]);
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  const computeFileHash = async (file) => {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const handleFiles = async (files) => {
    const totalFiles = files.length;
    if (totalFiles === 0) return;

    setBusy(true);
    setProgress({ active: true, percent: 2, label: `0/${totalFiles} dosya yükleniyor...` });

    try {
      const existingArchiveFiles = await base44.entities.ReconciliationFile.filter({ source }, '-created_date', 1000);
      const existingHashes = new Set(
        existingArchiveFiles
          .filter(f => f.status !== 'failed' && f.extracted_table?.content_hash)
          .map(f => f.extracted_table.content_hash)
      );

      const uploaded = [];
      let skippedCount = 0;
      let firstDetectedPeriod = null;

      for (let i = 0; i < totalFiles; i++) {
        const file = files[i];
        const folderPath = file.webkitRelativePath || file.relativePath || '';
        const meta = parseFolderMetadata(folderPath, file.name, [], period);
        if (meta.period && !firstDetectedPeriod) {
          firstDetectedPeriod = meta.period;
        }

        let contentHash = null;
        if (source === 'belge') {
          contentHash = await computeFileHash(file);
          if (existingHashes.has(contentHash)) {
            skippedCount += 1;
            continue;
          }
          existingHashes.add(contentHash);
        }

        setProgress({
          active: true,
          percent: Math.round(((i + 0.3) / (totalFiles * 2)) * 100),
          label: `Yükleniyor (${i + 1}/${totalFiles}): ${file.name}`,
        });
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        uploaded.push({
          file_uri,
          file_name: file.name,
          folder_path: folderPath,
          folder_period: meta.period || null,
          folder_company_name: meta.company_name || null,
          content_hash: contentHash,
        });
        const uploadPercent = Math.round(((i + 1) / (totalFiles * 2)) * 100);
        setProgress({
          active: true,
          percent: uploadPercent,
          label: `${uploaded.length}/${totalFiles - skippedCount} dosya yüklendi`,
        });
      }

      if (uploaded.length === 0 && skippedCount > 0) {
        setProgress({ active: false, percent: 100, label: 'Tamamlandı' });
        setResult(`Seçilen ${skippedCount} belge zaten yüklü olduğu için atlandı.`);
        toast.info(`Seçilen ${skippedCount} belge zaten mevcut, tekrar yüklenmedi.`);
        return;
      }

      if (firstDetectedPeriod && firstDetectedPeriod !== period) {
        setPeriod(firstDetectedPeriod);
      }
      const effectivePeriod = firstDetectedPeriod || period;

      let processedFiles = 0;
      let totalInserted = 0;
      const allErrors = [];
      const uploadCount = uploaded.length;

      setProgress({
        active: true,
        percent: 50,
        label: `Belgeler okunuyor (0/${uploadCount})...`,
      });

      for (let i = 0; i < uploadCount; i++) {
        const currentFile = uploaded[i];
        setProgress({
          active: true,
          percent: Math.round(((uploadCount + processedFiles + 0.2) / (uploadCount * 2)) * 100),
          label: `Belge okunuyor (${i + 1}/${uploadCount}): ${currentFile.file_name}`,
        });

        try {
          const response = await base44.functions.invoke('importReconciliationFiles', {
            source,
            period: effectivePeriod,
            files: [currentFile],
          });
          const summary = response?.data || {};
          totalInserted += Number(summary.inserted) || 0;
          if (summary.errors?.length) allErrors.push(...summary.errors);
          if (summary.skipped) skippedCount += Number(summary.skipped) || 0;
        } catch (error) {
          allErrors.push(`${currentFile.file_name}: ${error?.message || 'işlem başarısız'}`);
        }

        processedFiles += 1;
        const pct = Math.round(((uploadCount + processedFiles) / (uploadCount * 2)) * 100);
        const failure = allErrors.length ? ` • okunamayan: ${String(allErrors[0]).slice(0, 80)}` : '';
        const skippedNote = skippedCount > 0 ? ` (${skippedCount} mükerrer dosya atlandı)` : '';
        setProgress({
          active: true,
          percent: pct,
          label: `${processedFiles}/${uploadCount} belge işlendi (${totalInserted} satır)${skippedNote}`,
        });
        setResult(`${processedFiles}/${uploadCount} belge işlendi, ${totalInserted} satır eklendi${skippedNote}${failure}`);

        queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', effectivePeriod] });
        queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
        queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['bankTransactionsForMatrix'] });
      }

      setProgress({
        active: false,
        percent: 100,
        label: `Tamamlandı (${totalFiles}/${totalFiles} belge)`,
      });
    } catch (error) {
      setResult(`Yükleme başarısız: ${error?.message || 'bilinmeyen hata'}`);
      setProgress({ active: false, percent: 0, label: '' });
      toast.error('Dosya yüklenemedi');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3 md:p-6 space-y-4 md:space-y-6 w-full mx-auto overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">{title}</h1>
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

          <Button asChild variant="outline" size="sm" className="gap-1.5 flex-1 sm:flex-none">
            <Link to="/commission-reconciliation">
              Mutabakat Tablosu
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="max-w-xl">
        <ImportCard
          title={title}
          description={description}
          hint="Klasör veya dosya seçtiğinizde şirket ve ay bilgisi belgeden/klasörden otomatik alınır"
          icon={icon}
          busy={busy}
          progress={progress}
          onFiles={handleFiles}
          result={result}
        />
      </div>

      {source === 'banka' && <BankCompanyMonthlyTable selectedYear={year} />}

      <MonthlyFileArchive selectedYear={year} source={source} />
    </div>
  );
}