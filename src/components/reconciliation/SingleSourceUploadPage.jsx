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

  const [year, month] = (period || '').split('-');
  const years = useMemo(() => {
    const thisYear = Number(currentPeriod().slice(0, 4));
    return [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  }, []);

  const timersRef = useRef([]);
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  const handleFiles = async (files) => {
    setBusy(true);
    try {
      const uploaded = [];
      let firstDetectedPeriod = null;

      for (const file of files) {
        const folderPath = file.webkitRelativePath || file.relativePath || '';
        const meta = parseFolderMetadata(folderPath, file.name, [], period);
        if (meta.period && !firstDetectedPeriod) {
          firstDetectedPeriod = meta.period;
        }
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        uploaded.push({
          file_uri,
          file_name: file.name,
          folder_path: folderPath,
          folder_period: meta.period || null,
          folder_company_name: meta.company_name || null,
        });
      }

      if (firstDetectedPeriod && firstDetectedPeriod !== period) {
        setPeriod(firstDetectedPeriod);
      }
      const effectivePeriod = firstDetectedPeriod || period;

      const chunks = [];
      for (let i = 0; i < uploaded.length; i += 10) chunks.push(uploaded.slice(i, i + 10));

      let done = 0;
      let totalInserted = 0;
      setResult(`${uploaded.length} dosya (${chunks.length} grup) arka planda işleniyor...`);

      chunks.forEach(chunk => {
        base44.functions.invoke('importReconciliationFiles', { source, period: effectivePeriod, files: chunk })
          .then(response => {
            const summary = response?.data || {};
            totalInserted += Number(summary.inserted) || 0;
            done += 1;
            const failure = summary.errors?.length ? ` • okunamayan: ${String(summary.errors[0]).slice(0, 80)}` : '';
            setResult(`${done}/${chunks.length} grup işlendi, ${totalInserted} satır eklendi${failure}`);
            queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', period] });
            queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
            queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
            queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
          })
          .catch(error => {
            done += 1;
            setResult(`Hata: ${error?.message || 'işlem başarısız'}`);
          });
      });

      [20000, 60000, 120000].forEach(delay => {
        timersRef.current.push(setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['commissionRecords', period] });
          queryClient.invalidateQueries({ queryKey: ['bankTransactions', period] });
          queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
          queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
          queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
        }, delay));
      });
    } catch (error) {
      setResult(`Yükleme başarısız: ${error?.message || 'bilinmeyen hata'}`);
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
          onFiles={handleFiles}
          result={result}
        />
      </div>

      <MonthlyFileArchive period={period} onSelectPeriod={setPeriod} source={source} />
    </div>
  );
}