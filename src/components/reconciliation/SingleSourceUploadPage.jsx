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

  const handleFiles = async (files) => {
    const totalFiles = files.length;
    if (totalFiles === 0) return;

    setBusy(true);
    setProgress({ active: true, percent: 2, label: `0/${totalFiles} dosya yükleniyor...` });

    try {
      const uploaded = [];
      let firstDetectedPeriod = null;

      for (let i = 0; i < totalFiles; i++) {
        const file = files[i];
        const folderPath = file.webkitRelativePath || file.relativePath || '';
        const meta = parseFolderMetadata(folderPath, file.name, [], period);
        if (meta.period && !firstDetectedPeriod) {
          firstDetectedPeriod = meta.period;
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
        });
        const uploadPercent = Math.round(((i + 1) / (totalFiles * 2)) * 100);
        setProgress({
          active: true,
          percent: uploadPercent,
          label: `${i + 1}/${totalFiles} dosya yüklendi`,
        });
      }

      if (firstDetectedPeriod && firstDetectedPeriod !== period) {
        setPeriod(firstDetectedPeriod);
      }
      const effectivePeriod = firstDetectedPeriod || period;

      let processedFiles = 0;
      let totalInserted = 0;
      const allErrors = [];

      setProgress({
        active: true,
        percent: 50,
        label: `Belgeler okunuyor (0/${totalFiles})...`,
      });

      for (let i = 0; i < uploaded.length; i++) {
        const currentFile = uploaded[i];
        setProgress({
          active: true,
          percent: Math.round(((totalFiles + processedFiles + 0.2) / (totalFiles * 2)) * 100),
          label: `Belge okunuyor (${i + 1}/${totalFiles}): ${currentFile.file_name}`,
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
        } catch (error) {
          allErrors.push(`${currentFile.file_name}: ${error?.message || 'işlem başarısız'}`);
        }

        processedFiles += 1;
        const pct = Math.round(((totalFiles + processedFiles) / (totalFiles * 2)) * 100);
        const failure = allErrors.length ? ` • okunamayan: ${String(allErrors[0]).slice(0, 80)}` : '';
        setProgress({
          active: true,
          percent: pct,
          label: `${processedFiles}/${totalFiles} belge işlendi (${totalInserted} satır)`,
        });
        setResult(`${processedFiles}/${totalFiles} belge işlendi, ${totalInserted} satır eklendi${failure}`);

        queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', effectivePeriod] });
        queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
        queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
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
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">{title}</h1>
          <p className="text-xs md:text-sm text-muted-foreground">{description}</p>
          <p className="text-xs font-semibold text-primary mt-0.5">Seçili dönem: {periodLabel(period)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 text-muted-foreground" />
          <Select value={month} onValueChange={(m) => setPeriod(`${year}-${m}`)}>
            <SelectTrigger className="w-32 bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTHS.map((label, idx) => {
                const value = String(idx + 1).padStart(2, '0');
                return <SelectItem key={value} value={value}>{label}</SelectItem>;
              })}
            </SelectContent>
          </Select>

          <Select value={year} onValueChange={(y) => setPeriod(`${y}-${month}`)}>
            <SelectTrigger className="w-24 bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>

          <Button asChild variant="outline" size="sm" className="gap-1.5">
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
          hint="Klasör seçtiğinizde şirket ve ay bilgisi klasör adından otomatik alınır"
          icon={icon}
          busy={busy}
          progress={progress}
          onFiles={handleFiles}
          result={result}
        />
      </div>

      <MonthlyFileArchive period={period} onSelectPeriod={setPeriod} source={source} />
    </div>
  );
}