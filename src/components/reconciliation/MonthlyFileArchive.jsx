import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Archive, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Loader2, Table2, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MONTHS, periodLabel, toPeriod } from '@/lib/reconciliationUtils';
import UploadedDocumentTable from '@/components/reconciliation/UploadedDocumentTable';

const SOURCE_LABELS = { belge: 'Komisyon Belgesi', program: 'Program', banka: 'Banka' };

const formatTL = (value) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0)} ₺`;

export default function MonthlyFileArchive({ period, onSelectPeriod, selectedYear, source }) {
  const queryClient = useQueryClient();
  const [openingId, setOpeningId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [collapsedIds, setCollapsedIds] = useState({});

  const { data: files = [], isLoading } = useQuery({
    queryKey: ['reconciliationFiles'],
    queryFn: () => base44.entities.ReconciliationFile.filter({}, '-period', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: commissionRecords = [] } = useQuery({
    queryKey: ['allCommissionRecordsForArchive'],
    queryFn: () => base44.entities.CommissionRecord.list('-created_date', 1000),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: bankTransactions = [] } = useQuery({
    queryKey: ['allBankTransactionsForArchive'],
    queryFn: () => base44.entities.BankTransaction.list('-created_date', 1000),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => base44.entities.Company.list(),
  });

  const activeYear = selectedYear || (period ? String(period).slice(0, 4) : String(new Date().getFullYear()));

  const [companyFilter, setCompanyFilter] = useState('all');

  // Program listeleri aylıktır ve içinde tüm şirketlerin satırları bulunur.
  const programRecords = useMemo(() => commissionRecords.filter(r => r.source === 'program'), [commissionRecords]);
  const programCompanyMonth = useMemo(() => {
    const map = new Map();
    programRecords.forEach(r => {
      if (!r.period || !r.company_name) return;
      const key = `${r.company_name}|${r.period}`;
      const cur = map.get(key) || { amount: 0, rows: 0 };
      cur.amount += r.amount || 0;
      cur.rows += 1;
      map.set(key, cur);
    });
    return map;
  }, [programRecords]);

  const companyOptions = useMemo(() => {
    const names = source === 'program'
      ? programRecords.map(r => r.company_name)
      : (source ? files.filter(f => f.source === source) : files).map(f => f.company_name);
    return [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  }, [files, source, programRecords]);

  const months = useMemo(() => {
    const map = new Map();
    const filtered = (source ? files.filter(f => f.source === source) : files)
      .filter(f => {
        if (companyFilter === 'all') return true;
        return source === 'program'
          ? programCompanyMonth.has(`${companyFilter}|${f.period}`)
          : f.company_name === companyFilter;
      })
      .filter(f => !selectedYear || String(f.period || '').startsWith(`${selectedYear}-`));
    filtered.forEach(file => {
      const key = file.period || 'Tanımsız';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(file);
    });

    return [...map.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, list]) => {
        const agg = source === 'program' && companyFilter !== 'all'
          ? programCompanyMonth.get(`${companyFilter}|${key}`)
          : null;
        return {
          period: key,
          label: periodLabel(key),
          files: list,
          rows: agg ? agg.rows : list.reduce((sum, f) => sum + (f.row_count || 0), 0),
          amount: agg ? agg.amount : list.reduce((sum, f) => sum + (f.total_amount || 0), 0),
          failed: list.filter(f => f.status === 'failed').length,
        };
      });
  }, [files, source, selectedYear, companyFilter, programCompanyMonth]);

  // Şirket → aylar gruplaması
  const companyGroups = useMemo(() => {
    if (source === 'program') {
      return [{ name: null, months, amount: months.reduce((s, m) => s + m.amount, 0) }];
    }
    const map = new Map();
    months.forEach(month => {
      month.files.forEach(file => {
        const name = file.company_name || 'Tanımsız Şirket';
        if (!map.has(name)) map.set(name, new Map());
        const mMap = map.get(name);
        if (!mMap.has(month.period)) mMap.set(month.period, { ...month, files: [] });
        mMap.get(month.period).files.push(file);
      });
    });
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'tr'))
      .map(([name, mMap]) => {
        const list = [...mMap.values()].map(m => ({
          ...m,
          rows: m.files.reduce((s, f) => s + (f.row_count || 0), 0),
          amount: m.files.reduce((s, f) => s + (f.total_amount || 0), 0),
          failed: m.files.filter(f => f.status === 'failed').length,
        }));
        return { name, months: list, amount: list.reduce((s, m) => s + m.amount, 0) };
      });
  }, [months, source]);

  const companyYearStatusList = useMemo(() => {
    if (source === 'program') {
      const programNames = companyFilter === 'all' ? companyOptions : [companyFilter];
      return programNames.map(companyName => {
        const monthItems = MONTHS.map((label, idx) => {
          const mPeriod = `${activeYear}-${String(idx + 1).padStart(2, '0')}`;
          return { period: mPeriod, label, hasData: programCompanyMonth.has(`${companyName}|${mPeriod}`), errorMsg: null };
        });
        return { companyName, monthItems, missing: monthItems.filter(m => !m.hasData) };
      });
    }
    const yearFiles = (source ? files.filter(f => f.source === source) : files)
      .filter(f => String(f.period || '').startsWith(`${activeYear}-`));

    const validFiles = yearFiles.filter(f => {
      if (f.status === 'failed') return false;
      const internalPeriod = toPeriod(f.extracted_table?.headers?.period_text);
      if (internalPeriod && internalPeriod !== f.period) return false;
      return true;
    });

    const failedMap = new Map();
    yearFiles.forEach(f => {
      const internalPeriod = toPeriod(f.extracted_table?.headers?.period_text);
      const mismatch = internalPeriod && internalPeriod !== f.period
        ? `Dosya adındaki ay (${f.period}) ile belge içindeki dönem (${f.extracted_table?.headers?.period_text || internalPeriod}) aynı değil`
        : null;
      if (f.status === 'failed' || mismatch) {
        const key = `${f.company_name || ''}:${f.period}`;
        failedMap.set(key, f.error || mismatch || 'Hatalı belge');
      }
    });

    const names = companyFilter === 'all'
      ? (companyOptions.length > 0 ? companyOptions : ['Tüm Belgeler'])
      : [companyFilter];

    return names.map(companyName => {
      const uploadedSet = new Set(
        validFiles
          .filter(f => companyOptions.length === 0 || f.company_name === companyName)
          .map(f => f.period)
      );
      const monthItems = MONTHS.map((label, idx) => {
        const mPeriod = `${activeYear}-${String(idx + 1).padStart(2, '0')}`;
        const hasData = uploadedSet.has(mPeriod);
        const errorMsg = !hasData ? failedMap.get(`${companyName}:${mPeriod}`) : null;
        return { period: mPeriod, label, hasData, errorMsg };
      });
      const missing = monthItems.filter(m => !m.hasData);
      return { companyName, monthItems, missing };
    });
  }, [files, source, activeYear, companyFilter, companyOptions, programCompanyMonth]);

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

  const handleAssignCompany = async (file, companyId) => {
    const company = companies.find(c => c.id === companyId);
    if (!company) return;
    await base44.entities.ReconciliationFile.update(file.id, {
      company_id: company.id,
      company_name: company.name,
    });
    const matching = commissionRecords.filter(
      r => r.period === file.period
        && r.source === file.source
        && r.file_name === file.file_name
        && (file.company_id ? r.company_id === file.company_id : !r.company_id)
    );
    await Promise.all(
      matching.map(r => base44.entities.CommissionRecord.update(r.id, {
        company_id: company.id,
        company_name: company.name,
      }))
    );
    toast.success(`${file.file_name} → ${company.name} olarak güncellendi`);
    queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
    queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
    queryClient.invalidateQueries({ queryKey: ['commissionRecords'] });
  };

  const handleDeleteFile = async (file) => {
    if (!window.confirm(`"${file.file_name}" belgesini ve içindeki tüm verileri silmek istediğinize emin misiniz?`)) {
      return;
    }
    setDeletingId(file.id);
    try {
      if (file.source === 'banka') {
        if (file.file_name) {
          await base44.entities.BankTransaction.deleteMany({
            period: file.period,
            file_name: file.file_name,
          });
        }
      } else if (file.period && file.source && file.file_name) {
        // DİKKAT: Belge dosya adları tüm şirketlerde aynı olabilir (örn "03-MART.pdf").
        // Bu yüzden kayıtlar yalnızca bu dosyaya ait şirketle eşleşenler arasından seçilip
        // tek tek id ile silinir; aksi halde tek belge silindiğinde tüm şirketlerin o ayı gider.
        const candidates = await base44.entities.CommissionRecord.filter({
          period: file.period,
          source: file.source,
          file_name: file.file_name,
        }, '-created_date', 2000, 0);
        const targetIds = (candidates || [])
          .filter(r => file.source === 'program' || (r.company_id || null) === (file.company_id || null))
          .map(r => r.id);
        if (targetIds.length > 0) {
          await base44.entities.CommissionRecord.deleteMany({ id: { $in: targetIds } });
        }
      }
      await base44.entities.ReconciliationFile.delete(file.id);
      toast.success(`${file.file_name} ve bağlı verileri silindi`);
      queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
      queryClient.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
      queryClient.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
      queryClient.invalidateQueries({ queryKey: ['commissionRecords'] });
      queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    } catch (error) {
      toast.error('Silme işlemi başarısız: ' + (error?.message || 'bilinmeyen hata'));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleTable = (fileId) => {
    setCollapsedIds(prev => ({ ...prev, [fileId]: prev[fileId] === false }));
  };

  return (
    <Card className="border border-border shadow-sm bg-muted/30">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
          <Archive className="w-4 h-4 text-primary" />
          Aylık Dosya Arşivi & Çıkarılan Tablolar
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Yüklenen belgeler ve içlerinden çıkarılan tüm tablo satırları ait oldukları ayın altında listelenir
        </p>
      </CardHeader>
      <CardContent className="space-y-4 p-3 md:p-6 pt-0 md:pt-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">Şirket:</span>
          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger className="flex-1 sm:flex-none sm:w-56 h-8 bg-card text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              {companyOptions.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-1.5">
          {companyYearStatusList.map(({ companyName, monthItems, missing }) => (
            <div
              key={companyName}
              className="flex items-center justify-between gap-1.5 rounded border border-border bg-background/70 px-2 py-1"
            >
              <div className="flex items-center gap-1 min-w-0 flex-1">
                <span className="text-[11px] font-semibold text-foreground truncate" title={companyName}>
                  {companyName}
                </span>
                <span className="text-[10px] text-muted-foreground shrink-0">
                  ({12 - missing.length}/12)
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {monthItems.map((m, idx) => (
                  <span
                    key={m.period}
                    className={`w-4 h-4 rounded-sm flex items-center justify-center text-[9px] font-bold leading-none border ${
                      m.hasData
                        ? 'bg-emerald-500/15 border-emerald-400 text-emerald-700'
                        : m.errorMsg
                          ? 'bg-amber-500/25 border-amber-500 text-amber-800 ring-1 ring-destructive/50'
                          : 'bg-red-500/10 border-red-200 text-red-500/80'
                    }`}
                    title={`${companyName} - ${m.label} ${activeYear}: ${m.hasData ? 'Yüklü' : (m.errorMsg ? `UYARI: ${m.errorMsg}` : 'Eksik')}`}
                  >
                    {m.errorMsg ? '!' : idx + 1}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-24">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : months.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-8">Henüz arşivlenmiş dosya yok</p>
        ) : (
          <div className="space-y-5">
            {companyGroups.map(group => (
            <div key={group.name || 'all'} className="space-y-2">
              {group.name && (
                <div className="flex items-center justify-between gap-2 border-b-2 border-primary/40 pb-1.5">
                  <span className="font-bold text-base md:text-lg text-primary">{group.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {group.months.length} ay • <strong className="text-foreground tabular-nums">{formatTL(group.amount)}</strong>
                  </span>
                </div>
              )}
              <div className="space-y-3 pl-0 md:pl-3">
            {group.months.map(month => (
              <div
                key={month.period}
                className="rounded-lg border border-border bg-card/60 p-3"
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

                <div className="mt-2 space-y-2">
                  {month.files.map(file => {
                    const fileRecords = file.source === 'banka'
                      ? bankTransactions.filter(r => r.period === file.period && r.file_name === file.file_name)
                      : commissionRecords.filter(r => r.period === file.period && r.source === file.source && r.file_name === file.file_name
                          && (file.source === 'program' || !file.company_id || r.company_id === file.company_id));
                    const isCollapsed = collapsedIds[file.id] !== false;

                    return (
                      <div key={file.id} className="bg-background/60 rounded-lg p-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {file.status === 'failed' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-muted font-semibold">{SOURCE_LABELS[file.source] || file.source}</span>
                          {file.company_name && (
                            <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold">{file.company_name}</span>
                          )}
                          <span className="font-medium truncate max-w-full sm:max-w-[260px] basis-full sm:basis-auto" title={file.file_name}>{file.file_name}</span>
                          <span className="text-muted-foreground">{(file.row_count || 0).toLocaleString('tr-TR')} satır</span>
                          <span className="text-muted-foreground tabular-nums font-semibold">{formatTL(file.total_amount)}</span>
                          {file.status === 'failed' && (
                            <span className="text-red-600 truncate max-w-[360px]" title={file.error}>{file.error || 'okunamadı'}</span>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:ml-auto">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 text-[11px] px-2 gap-1"
                              onClick={() => toggleTable(file.id)}
                            >
                              <Table2 className="w-3 h-3" />
                              {isCollapsed ? 'Tabloyu Göster' : 'Tabloyu Gizle'}
                              {isCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 text-[11px] px-2 gap-1"
                              disabled={openingId === file.id || !file.file_uri}
                              onClick={() => openFile(file)}
                            >
                              {openingId === file.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ExternalLink className="w-3 h-3" />}
                              Belgeyi Aç
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-6 text-[11px] px-2 gap-1"
                              disabled={deletingId === file.id}
                              onClick={() => handleDeleteFile(file)}
                            >
                              {deletingId === file.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                              Sil
                            </Button>
                          </div>
                        </div>

                        {!isCollapsed && file.status !== 'failed' && (
                          <UploadedDocumentTable
                            file={file}
                            records={fileRecords}
                            companies={companies}
                            onAssignCompany={handleAssignCompany}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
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