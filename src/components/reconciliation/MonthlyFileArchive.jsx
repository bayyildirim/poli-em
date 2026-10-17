import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Archive, AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { periodLabel } from '@/lib/reconciliationUtils';

const SOURCE_LABELS = { belge: 'Komisyon Belgesi', program: 'Program', banka: 'Banka' };

const formatTL = (value) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0)} ₺`;

export default function MonthlyFileArchive({ period, onSelectPeriod, source }) {
  const [openingId, setOpeningId] = useState(null);

  const { data: files = [], isLoading } = useQuery({
    queryKey: ['reconciliationFiles'],
    queryFn: () => base44.entities.ReconciliationFile.filter({}, '-period', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const months = useMemo(() => {
    const map = new Map();
    const filtered = source ? files.filter(f => f.source === source) : files;
    filtered.forEach(file => {
      const key = file.period || 'Tanımsız';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(file);
    });

    return [...map.entries()].map(([key, list]) => ({
      period: key,
      label: periodLabel(key),
      files: list,
      rows: list.reduce((sum, f) => sum + (f.row_count || 0), 0),
      amount: list.reduce((sum, f) => sum + (f.total_amount || 0), 0),
      failed: list.filter(f => f.status === 'failed').length,
    }));
  }, [files]);

  // Programda saklanan dosyayı imzalı bağlantıyla açar
  const openFile = async (file) => {
    if (!file.file_uri) {
      toast.error('Bu kaydın dosyası bulunamadı');
      return;
    }
    setOpeningId(file.id);
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
        file_uri: file.file_uri,
        expires_in: 900,
      });
      window.open(signed_url, '_blank', 'noopener');
    } catch (error) {
      toast.error('Dosya açılamadı: ' + (error?.message || 'bilinmeyen hata'));
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <Card className="border border-border shadow-sm bg-muted/30">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
          <Archive className="w-4 h-4 text-primary" />
          Aylık Dosya Arşivi
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Yüklenen komisyon belgesi, program ve banka dosyaları ait oldukları ayın altında listelenir
        </p>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center h-24">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : months.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-8">Henüz arşivlenmiş dosya yok</p>
        ) : (
          <div className="space-y-3">
            {months.map(month => (
              <div
                key={month.period}
                className={`rounded-lg border p-3 ${month.period === period ? 'border-primary bg-primary/5' : 'border-border bg-card/60'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-bold text-sm md:text-base">{month.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {month.files.length} dosya • {month.rows.toLocaleString('tr-TR')} satır
                    </span>
                    {month.failed > 0 && (
                      <span className="text-xs font-semibold text-red-600">{month.failed} dosya okunamadı</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-primary tabular-nums">{formatTL(month.amount)}</span>
                    {onSelectPeriod && month.period !== 'Tanımsız' && month.period !== period && (
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onSelectPeriod(month.period)}>
                        Bu ayı aç
                      </Button>
                    )}
                  </div>
                </div>

                <div className="mt-2 space-y-1">
                  {month.files.map(file => (
                    <div key={file.id} className="flex flex-wrap items-center gap-2 text-xs bg-background/60 rounded px-2 py-1.5">
                      {file.status === 'failed' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-muted font-semibold">{SOURCE_LABELS[file.source] || file.source}</span>
                      <span className="font-medium truncate max-w-[260px]" title={file.file_name}>{file.file_name}</span>
                      <span className="text-muted-foreground">{(file.row_count || 0).toLocaleString('tr-TR')} satır</span>
                      <span className="text-muted-foreground tabular-nums">{formatTL(file.total_amount)}</span>
                      {file.status === 'failed' && (
                        <span className="text-red-600 truncate max-w-[360px]" title={file.error}>{file.error || 'okunamadı'}</span>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px] px-2 gap-1 ml-auto"
                        disabled={openingId === file.id || !file.file_uri}
                        onClick={() => openFile(file)}
                      >
                        {openingId === file.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ExternalLink className="w-3 h-3" />}
                        Aç
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}