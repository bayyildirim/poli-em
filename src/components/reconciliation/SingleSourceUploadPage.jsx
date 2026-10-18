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
  const queueRef = useRef([]);
  const runningRef = useRef(false);
  const statsRef = useRef({ total: 0, done: 0, inserted: 0, skipped: 0, errors: [] });
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  const computeFileHash = async (file) => {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const processQueue = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);

    try {
      const existingArchiveFiles = await base44.entities.ReconciliationFile.filter({ source }, '-created_date', 1000);
      const existingHashes = new Set(
        existingArchiveFiles
          .filter(f => f.status !== 'failed' && f.extracted_table?.content_hash)
          .map(f => f.extracted_table.content_hash)
      );

      while (queueRef.current.length > 0) {
        const item = queueRef.current.shift();
        const { file, fallbackPeriod } = item;
        const folderPath = file.webkitRelativePath || file.relativePath || '';
        const meta = parseFolderMetadata(folderPath, file.name, [], fallbackPeriod);
        const targetPeriod = meta.period || fallbackPeriod;

        const currentIdx = statsRef.current.done + 1;
        const totalInRun = statsRef.current.total;

        let contentHash = null;
        if (source === 'belge') {
          contentHash = await computeFileHash(file);
          if (existingHashes.has(contentHash)) {
            statsRef.current.skipped += 1;
            statsRef.current.done += 1;
            const pct = Math.round((statsRef.current.done / Math.max(1, statsRef.current.total)) * 100);
            const skippedNote = ` (${statsRef.current.skipped} aynı içerikli dosya atlandı)`;
            setProgress({
              active: true,
              percent: pct,
              label: `Atlandı (${statsRef.current.done}/${statsRef.current.total}): ${file.name}`,
            });
            setResult(`${statsRef.current.done}/${statsRef.current.total} belge işlendi, ${statsRef.current.inserted} satır eklendi${skippedNote}`);
            continue;
          }
          existingHashes.add(contentHash);
        }

        const uploadPct = Math.round(((statsRef.current.done + 0.3) / Math.max(1, totalInRun)) * 100);
        setProgress({
          active: true,
          percent: uploadPct,
          label: `Yükleniyor (${currentIdx}/${statsRef.current.total}): ${file.name}`,
        });

        try {
          const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
          const readPct = Math.round(((statsRef.current.done + 0.65) / Math.max(1, statsRef.current.total)) * 100);
          setProgress({
            active: true,
            percent: readPct,
            label: `Belge okunuyor (${currentIdx}/${statsRef.current.total}): ${file.name}`,
          });

          const response = await base44.functions.invoke('importReconciliationFiles', {
            source,
            period: targetPeriod,
            files: [{
              file_uri,
              file_name: file.name,
              folder_path: folderPath,
              folder_period: meta.period || null,
              folder_company_name: meta.company_name || null,
              content_hash: contentHash,
            }],
          });

          const summary = response?.data || {};
          statsRef.current.inserted += Number(summary.inserted) || 0;
          if (summary.errors?.length) statsRef.current.errors.push(...summary.errors);
          if (summary.skipped) statsRef.current.skipped += Number(summary.skipped) || 0;
        } catch (error) {
          statsRef.current.errors.push(`${file.name}: ${error?.message || 'işlem başarısız'}`);
        }

        statsRef.current.done += 1;
        const pct = Math.round((statsRef.current.done / Math.max(1, statsRef.current.total)) * 100);
        const failure = statsRef.current.errors.length
          ? ` • okunamayan: ${String(statsRef.current.errors[0]).slice(0, 80)}`
          : '';
        const skippedNote = statsRef.current.skipped > 0
          ? ` (${statsRef.current.skipped} aynı içerikli dosya atlandı)`
          : '';

        setProgress({
          active: true,
          percent: pct,
          label: `${statsRef.current.done}/${statsRef.current.total} belge işlendi (${statsRef.current.inserted} satır)${skippedNote}`,
        });
        setResult(`${statsRef.current.done}/${statsRef.current.total} belge işlendi, ${statsRef.current.inserted} satır eklendi${skippedNote}${failure}`);

        queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', targetPeriod] });
        queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
        queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['bankTransactionsForMatrix'] });
      }

      setProgress({
        active: false,
        percent: 100,
        label: `Tamamlandı (${statsRef.current.done}/${statsRef.current.total} belge)`,
      });
    } catch (error) {
      setResult(`Yükleme başarısız: ${error?.message || 'bilinmeyen hata'}`);
      setProgress({ active: false, percent: 0, label: '' });
      toast.error('Dosya yüklenemedi');
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const handleFiles = (files) => {
    const incoming = Array.from(files || []);
    if (incoming.length === 0) return;

    if (!runningRef.current) {
      statsRef.current = { total: incoming.length, done: 0, inserted: 0, skipped: 0, errors: [] };
    } else {
      statsRef.current.total += incoming.length;
      toast.success(`${incoming.length} belge yükleme kuyruğuna eklendi (Toplam: ${statsRef.current.total})`);
    }

    incoming.forEach(file => {
      queueRef.current.push({ file, fallbackPeriod: period });
    });

    const pct = Math.round((statsRef.current.done / Math.max(1, statsRef.current.total)) * 100);
    setProgress(prev => ({
      active: true,
      percent: runningRef.current ? pct : 2,
      label: prev.active && runningRef.current
        ? `${prev.label.split('):')[0].replace(/\/\d+/, `/${statsRef.current.total}`)}): ${prev.label.split('): ')[1] || ''}`
        : `0/${statsRef.current.total} dosya kuyruğa alındı...`,
    }));

    processQueue();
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