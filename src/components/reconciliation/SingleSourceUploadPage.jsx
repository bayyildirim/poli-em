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
  const [batches, setBatches] = useState([]);

  const [year, month] = (period || '').split('-');
  const years = useMemo(() => {
    const thisYear = Number(currentPeriod().slice(0, 4));
    return [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  }, []);

  const timersRef = useRef([]);
  const batchQueueRef = useRef([]);
  const processingRef = useRef(false);
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  const computeFileHash = async (file) => {
    try {
      const buffer = await file.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return null;
    }
  };

  const updateBatch = (batchId, updater) => {
    setBatches(prev => prev.map(b => (b.id === batchId ? { ...b, ...(typeof updater === 'function' ? updater(b) : updater) } : b)));
  };

  const executeSingleBatch = async ({ batchId, title, incoming, fallbackPeriod }) => {
    try {
      const existingArchiveFiles = await base44.entities.ReconciliationFile.filter({ source }, '-created_date', 1000);
      const existingHashes = new Set(
        existingArchiveFiles
          .filter(f => f.status !== 'failed' && f.extracted_table?.content_hash)
          .map(f => f.extracted_table.content_hash)
      );

      let done = 0;
      let inserted = 0;
      let skipped = 0;
      const errors = [];
      const total = incoming.length;

      for (let i = 0; i < total; i++) {
        const file = incoming[i];
        const folderPath = file.webkitRelativePath || file.relativePath || '';
        const meta = parseFolderMetadata(folderPath, file.name, [], fallbackPeriod);
        const targetPeriod = meta.period || fallbackPeriod;

        let contentHash = null;
        if (source === 'belge') {
          contentHash = await computeFileHash(file);
          if (contentHash && existingHashes.has(contentHash)) {
            skipped += 1;
            done += 1;
            const pct = Math.round((done / total) * 100);
            const summaryLine = `${done}/${total} belge işlendi, ${inserted} satır eklendi (${skipped} aynı içerikli atlandı)`;
            updateBatch(batchId, {
              done,
              percent: pct,
              label: done === total ? 'Tamamlandı (Mevcut belgeler atlandı)' : `Atlandı (${done}/${total}): ${file.name}`,
              subtext: summaryLine,
              status: done === total ? 'done' : 'running',
            });
            setResult(`${title}: ${summaryLine}`);
            continue;
          }
          if (contentHash) existingHashes.add(contentHash);
        }

        updateBatch(batchId, {
          status: 'running',
          percent: Math.max(5, Math.round(((done + 0.3) / total) * 100)),
          label: `Yükleniyor (${done + 1}/${total}): ${file.name}`,
        });

        try {
          const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
          updateBatch(batchId, {
            percent: Math.max(10, Math.round(((done + 0.65) / total) * 100)),
            label: `Belge okunuyor (${done + 1}/${total}): ${file.name}`,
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
          inserted += Number(summary.inserted) || 0;
          if (summary.errors?.length) errors.push(...summary.errors);
          if (summary.skipped) skipped += Number(summary.skipped) || 0;
        } catch (error) {
          errors.push(`${file.name}: ${error?.message || 'işlem başarısız'}`);
        }

        done += 1;
        const pct = Math.round((done / total) * 100);
        const skippedNote = skipped > 0 ? ` (${skipped} aynı içerikli atlandı)` : '';
        const errNote = errors.length > 0 ? ` • hata: ${String(errors[0]).slice(0, 60)}` : '';
        const summaryLine = `${done}/${total} belge işlendi, ${inserted} satır eklendi${skippedNote}${errNote}`;

        updateBatch(batchId, {
          done,
          percent: pct,
          label: done === total ? 'Tamamlandı' : `İşlendi (${done}/${total}): ${file.name}`,
          subtext: summaryLine,
          status: done === total ? 'done' : 'running',
        });
        setResult(`${title}: ${summaryLine}`);

        queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', targetPeriod] });
        queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
        queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
        queryClient.invalidateQueries({ queryKey: ['bankTransactionsForMatrix'] });
      }

      if (inserted === 0 && skipped > 0 && errors.length === 0) {
        toast.info(`${title}: Seçilen ${skipped} belge zaten yüklü olduğu için atlandı.`);
      } else if (inserted > 0) {
        toast.success(`${title}: ${inserted} satır başarıyla eklendi.`);
      }
    } catch (error) {
      updateBatch(batchId, {
        status: 'done',
        label: `Hata: ${error?.message || 'bilinmeyen hata'}`,
      });
      toast.error(`${title} yüklenemedi: ${error?.message || 'hata'}`);
    } finally {
      const timer = setTimeout(() => {
        setBatches(prev => prev.filter(b => b.id !== batchId));
      }, 8000);
      timersRef.current.push(timer);
    }
  };

  const drainBatchQueue = async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    setBusy(true);
    try {
      while (batchQueueRef.current.length > 0) {
        const nextBatch = batchQueueRef.current.shift();
        await executeSingleBatch(nextBatch);
      }
    } finally {
      processingRef.current = false;
      setBusy(false);
    }
  };

  const handleFiles = (files) => {
    const incoming = Array.from(files || []);
    if (incoming.length === 0) return;

    const firstFile = incoming[0];
    const firstPath = firstFile.webkitRelativePath || firstFile.relativePath || '';
    const firstMeta = parseFolderMetadata(firstPath, firstFile.name, [], period);
    const folderRoot = firstPath ? firstPath.split('/')[0] : '';
    const batchTitle = firstMeta.company_name || folderRoot || (incoming.length === 1 ? firstFile.name : `${incoming.length} Belge`);
    const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const isQueued = processingRef.current;

    setBatches(prev => [
      ...prev,
      {
        id: batchId,
        title: batchTitle,
        total: incoming.length,
        done: 0,
        percent: isQueued ? 0 : 2,
        label: isQueued ? `Sırada bekliyor (${incoming.length} belge)...` : `Başlatılıyor (0/${incoming.length})...`,
        subtext: isQueued ? 'Mevcut şirket tamamlandığında otomatik başlayacak' : '',
        status: 'running',
      },
    ]);

    batchQueueRef.current.push({
      batchId,
      title: batchTitle,
      incoming,
      fallbackPeriod: period,
    });

    drainBatchQueue();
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
          batches={batches}
          onFiles={handleFiles}
          result={result}
        />
      </div>

      {source === 'banka' && <BankCompanyMonthlyTable selectedYear={year} />}

      <MonthlyFileArchive selectedYear={year} source={source} />
    </div>
  );
}