import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { currentPeriod, defaultReconciliationPeriod, toPeriod } from '@/lib/reconciliationUtils';
import { getBatches, getResult, isBusy, startUploadBatch, subscribeUploads } from '@/lib/reconciliationUploadStore';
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
  const [busy, setBusy] = useState(() => isBusy(source));
  const [result, setResult] = useState(() => getResult(source));
  const [progress, setProgress] = useState({ active: false, percent: 0, label: '' });
  const [batches, setBatches] = useState(() => getBatches().filter(b => b.source === source));

  // Yükleme arka planda sürdüğü için durumu merkezi depodan dinle
  useEffect(() => {
    const sync = () => {
      setBatches(getBatches().filter(b => b.source === source));
      setResult(getResult(source));
      setBusy(isBusy(source));
    };
    sync();
    return subscribeUploads(sync);
  }, [source]);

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

  const handleFiles = (files) => {
    startUploadBatch({ source, files, companies, fallbackPeriod: period });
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