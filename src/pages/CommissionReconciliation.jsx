import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { currentPeriod, toAmount } from '@/lib/reconciliationUtils';
import { Coins, FileSpreadsheet, Landmark, Loader2 } from 'lucide-react';
import PeriodSelector from '@/components/reconciliation/PeriodSelector';
import ImportCard from '@/components/reconciliation/ImportCard';
import ReconciliationSummary from '@/components/reconciliation/ReconciliationSummary';
import ReconciliationTable from '@/components/reconciliation/ReconciliationTable';
import UnmatchedBankList from '@/components/reconciliation/UnmatchedBankList';
import MonthlyFileArchive from '@/components/reconciliation/MonthlyFileArchive';

export default function CommissionReconciliation() {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(currentPeriod());
  const [busy, setBusy] = useState({ belge: false, program: false, banka: false });
  const [results, setResults] = useState({ belge: '', program: '', banka: '' });

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => base44.entities.Company.list(),
  });
  const { data: commissionRecords = [], isLoading: loadingCommissions } = useQuery({
    queryKey: ['commissionRecords', period],
    queryFn: () => base44.entities.CommissionRecord.filter({ period }, '-created_date', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const { data: bankTransactions = [], isLoading: loadingBank } = useQuery({
    queryKey: ['bankTransactions', period],
    queryFn: () => base44.entities.BankTransaction.filter({ period }, '-transaction_date', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const years = useMemo(() => {
    const thisYear = Number(currentPeriod().slice(0, 4));
    return [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  }, []);

  const rows = useMemo(() => {
    const map = new Map();
    const ensure = (name, companyId) => {
      const key = name || 'Tanımsız';
      if (!map.has(key)) map.set(key, { name: key, companyId: companyId || null, belge: 0, program: 0, banka: 0 });
      const row = map.get(key);
      if (!row.companyId && companyId) row.companyId = companyId;
      return row;
    };

    commissionRecords.forEach(c => {
      const row = ensure(c.company_name, c.company_id);
      if (c.source === 'program') {
        row.program += toAmount(c.amount);
      } else {
        row.belge += toAmount(c.amount);
      }
    });
    bankTransactions.filter(t => t.amount > 0).forEach(t => {
      ensure(t.company_name, t.company_id).banka += toAmount(t.amount);
    });

    return [...map.values()].sort((a, b) => (b.belge - a.belge) || (b.program - a.program));
  }, [commissionRecords, bankTransactions]);

  const totals = useMemo(() => ({
    belge: rows.reduce((sum, r) => sum + r.belge, 0),
    program: rows.reduce((sum, r) => sum + r.program, 0),
    banka: rows.reduce((sum, r) => sum + r.banka, 0),
    belgeCount: commissionRecords.filter(c => c.source !== 'program').length,
    programCount: commissionRecords.filter(c => c.source === 'program').length,
    bankaCount: bankTransactions.filter(t => t.amount > 0).length,
  }), [rows, commissionRecords, bankTransactions]);

  const unmatchedBank = useMemo(
    () => bankTransactions.filter(t => !t.matched && t.amount > 0),
    [bankTransactions],
  );

  const formatTL = (value) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0)} ₺`;

  const handleAssignCompany = async (oldName, companyId) => {
    const company = companies.find(c => c.id === companyId);
    if (!company) return;
    const matchingCommissions = commissionRecords.filter(c => (c.company_name || 'Tanımsız') === oldName);
    const matchingBanks = bankTransactions.filter(t => (t.company_name || 'Tanımsız') === oldName);
    await Promise.all([
      ...matchingCommissions.map(c => base44.entities.CommissionRecord.update(c.id, { company_id: company.id, company_name: company.name })),
      ...matchingBanks.map(t => base44.entities.BankTransaction.update(t.id, { company_id: company.id, company_name: company.name, matched: true })),
    ]);
    queryClient.invalidateQueries({ queryKey: ['commissionRecords', period] });
    queryClient.invalidateQueries({ queryKey: ['bankTransactions', period] });
    toast.success(`${company.name} olarak eşleştirildi`);
  };

  const timersRef = useRef([]);
  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

  // Dosyalar gizli alana yüklenir, çıkarım arka planda sunucuda sürer; sayfa beklemez.
  const handleFiles = async (files, source) => {
    setBusy(b => ({ ...b, [source]: true }));
    try {
      const uploaded = [];
      for (const file of files) {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        uploaded.push({ file_uri, file_name: file.name });
      }

      const chunks = [];
      for (let i = 0; i < uploaded.length; i += 10) chunks.push(uploaded.slice(i, i + 10));

      let done = 0;
      let totalInserted = 0;
      setResults(r => ({ ...r, [source]: `${chunks.length} grup arka planda işleniyor...` }));

      chunks.forEach(chunk => {
        base44.functions.invoke('importReconciliationFiles', { source, period, files: chunk })
          .then(response => {
            const summary = response?.data || {};
            totalInserted += Number(summary.inserted) || 0;
            done += 1;
            const failure = summary.errors?.length ? ` • okunamayan: ${String(summary.errors[0]).slice(0, 80)}` : '';
            setResults(r => ({ ...r, [source]: `${done}/${chunks.length} grup işlendi, ${totalInserted} satır eklendi${failure}` }));
            queryClient.invalidateQueries({ queryKey: [source === 'banka' ? 'bankTransactions' : 'commissionRecords', period] });
            queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
          })
          .catch(error => {
            done += 1;
            setResults(r => ({ ...r, [source]: `Hata: ${error?.message || 'işlem başarısız'}` }));
          });
      });

      // Arka plan işi sürerken tablo birkaç kez tazelenir
      [20000, 60000, 120000].forEach(delay => {
        timersRef.current.push(setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['commissionRecords', period] });
          queryClient.invalidateQueries({ queryKey: ['bankTransactions', period] });
          queryClient.invalidateQueries({ queryKey: ['reconciliationFiles'] });
        }, delay));
      });
    } catch (error) {
      setResults(r => ({ ...r, [source]: `Yükleme başarısız: ${error?.message || 'bilinmeyen hata'}` }));
      toast.error('Dosya yüklenemedi');
    } finally {
      setBusy(b => ({ ...b, [source]: false }));
    }
  };

  const isLoading = loadingCommissions || loadingBank;

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 w-full mx-auto">
      <PeriodSelector period={period} onChange={setPeriod} years={years} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <ImportCard
          title="Şirket Komisyon Belgeleri"
          description="Şirketlerin aylık komisyon gider belgeleri"
          hint="Excel veya PDF"
          icon={FileSpreadsheet}
          busy={busy.belge}
          onFiles={(files) => handleFiles(files, 'belge')}
          result={results.belge}
        />
        <ImportCard
          title="Program Üretim & Komisyonu"
          description="Diğer programdan alınan aylık komisyon listesi"
          hint="Excel veya PDF"
          icon={Coins}
          busy={busy.program}
          onFiles={(files) => handleFiles(files, 'program')}
          result={results.program}
        />
        <ImportCard
          title="Banka Hesap Hareketleri"
          description="Aylık banka hesap hareketleri"
          hint="Excel veya PDF"
          icon={Landmark}
          busy={busy.banka}
          onFiles={(files) => handleFiles(files, 'banka')}
          result={results.banka}
        />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <ReconciliationSummary totals={totals} formatTL={formatTL} />
          <ReconciliationTable
            rows={rows}
            totals={totals}
            formatTL={formatTL}
            companies={companies}
            onAssignCompany={handleAssignCompany}
          />
          <UnmatchedBankList transactions={unmatchedBank} formatTL={formatTL} />
          <MonthlyFileArchive period={period} onSelectPeriod={setPeriod} />
        </>
      )}
    </div>
  );
}