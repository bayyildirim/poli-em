import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import {
  bankSourceLabel,
  commissionPeriodForOffset,
  currentPeriod,
  defaultReconciliationPeriod,
  foldTr,
  isExtraCommissionRow,
  isInWeeklyPaymentWindow,
  paymentOffsetMonths,
  periodLabel,
  shiftPeriod,
  toAmount,
} from '@/lib/reconciliationUtils';
import { CalendarDays, Coins, FileSpreadsheet, Landmark, Loader2, Scale, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PeriodSelector from '@/components/reconciliation/PeriodSelector';
import ReconciliationSummary from '@/components/reconciliation/ReconciliationSummary';
import ReconciliationTable from '@/components/reconciliation/ReconciliationTable';
import ExtraCommissionTable from '@/components/reconciliation/ExtraCommissionTable';
import ReconciliationDetailDialog from '@/components/reconciliation/ReconciliationDetailDialog';
import UnmatchedBankList from '@/components/reconciliation/UnmatchedBankList';
import SingleSourceUploadPage from '@/components/reconciliation/SingleSourceUploadPage';
import PaymentRuleSettings from '@/components/reconciliation/PaymentRuleSettings';

const TABS = [
  { key: 'mutabakat', label: 'Mutabakat Tablosu', icon: Scale },
  { key: 'belge', label: 'Şirket Komisyon Belgeleri', icon: FileSpreadsheet },
  { key: 'program', label: 'Program Üretim & Komisyonu', icon: Coins },
  { key: 'banka', label: 'Banka Hesap Hareketleri', icon: Landmark },
  { key: 'kurallar', label: 'Ödeme Kuralları', icon: CalendarDays },
];

const isNonCommissionOrPension = (t) => {
  const d = foldTr(t.description || '');
  const c = foldTr(t.company_name || '');
  return d.includes('YASAM') || d.includes('EMEKLILIK') || d.includes('BES PES') || c.includes('YASAM') || c.includes('EMEKLILIK');
};

export default function CommissionReconciliation() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') || 'mutabakat';
  const activeTab = TABS.some(t => t.key === rawTab) ? rawTab : 'mutabakat';
  const setActiveTab = (tab) => {
    setSearchParams(tab === 'mutabakat' ? {} : { tab }, { replace: true });
  };

  const [periods, setPeriods] = useState(() => [defaultReconciliationPeriod()]);
  const [showAll, setShowAll] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState('all');
  const [detailSelection, setDetailSelection] = useState(null);
  const periodKey = periods.join(',');
  const primaryPeriod = periods[periods.length - 1];
  const periodText = periods.map(periodLabel).join(' + ');
  // Tek dönem seçimi: tıklanan dönem seçili dönemin yerine geçer
  const selectPeriod = (p) => {
    setShowAll(false);
    setPeriods([p]);
  };
  const addPeriod = (p) => {
    setShowAll(false);
    setPeriods([p]);
  };

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: async () => {
      const list = await base44.entities.Company.list();
      return (list || []).filter(c => c.is_active !== false);
    },
  });
  const { data: allFiles = [] } = useQuery({
    queryKey: ['reconciliationFiles'],
    queryFn: () => base44.entities.ReconciliationFile.filter({ status: 'ok' }, '-period', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const { data: commissionRecords = [], isLoading: loadingCommissions } = useQuery({
    queryKey: ['commissionRecords', showAll ? 'all' : periodKey],
    queryFn: () => showAll
      ? base44.entities.CommissionRecord.filter({}, '-created_date', 5000)
      : base44.entities.CommissionRecord.filter({ period: { $in: periods } }, '-created_date', periods.length * 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  // Şirket bazlı para yatma kuralı: şirket kaydındaki ay farkı (boşsa Türkiye Sigorta 0, diğerleri 1)
  const offsetByName = useMemo(() => {
    const map = {};
    companies.forEach(c => {
      if (!c.name) return;
      if (c.payment_offset_months === null || c.payment_offset_months === undefined || c.payment_offset_months === '') return;
      const n = Number(c.payment_offset_months);
      if (Number.isFinite(n)) map[foldTr(c.name)] = n;
    });
    return map;
  }, [companies]);
  const offsetFor = (companyName) => paymentOffsetMonths(companyName, offsetByName);
  // Haftalık (salı) ödeyen şirketler: cumartesi dahil üretim sonraki salı ödenir
  const weeklyByName = useMemo(() => {
    const set = new Set();
    companies.forEach(c => {
      if (c.name && c.payment_schedule === 'weekly_tuesday') set.add(foldTr(c.name));
    });
    return set;
  }, [companies]);
  const isWeeklyPayer = (companyName) => weeklyByName.has(foldTr(companyName || ''));
  const maxOffset = useMemo(() => {
    const vals = companies
      .map(c => Number(c.payment_offset_months))
      .filter(v => Number.isFinite(v) && v >= 0 && v <= 6);
    return Math.max(1, ...vals);
  }, [companies]);
  const bankTargetPeriods = useMemo(() => {
    const out = new Set();
    periods.forEach(p => {
      for (let i = 1; i <= maxOffset; i++) out.add(shiftPeriod(p, i));
      // Haftalık ödeyenlerde dönem sonu ödemesi sonraki ayın ilk salısına kayar
      if (weeklyByName.size > 0) out.add(shiftPeriod(p, 1));
    });
    return [...out].sort();
  }, [periods, maxOffset, weeklyByName]);

  const { data: rawBankTransactions = [], isLoading: loadingBank } = useQuery({
    queryKey: ['bankTransactions', showAll ? 'all' : `${periodKey}_${bankTargetPeriods.join(',')}`],
    queryFn: () => showAll
      ? base44.entities.BankTransaction.filter({}, '-transaction_date', 5000)
      : base44.entities.BankTransaction.filter({ period: { $in: [...periods, ...bankTargetPeriods] } }, '-transaction_date', periods.length * 1000),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const availablePeriods = useMemo(() => {
    const set = new Set();
    allFiles.forEach(f => {
      if (!f.period || !/^\d{4}-\d{2}$/.test(f.period)) return;
      if (f.source === 'banka') return;
      set.add(f.period);
    });
    // Belgesi henüz yüklenmemiş olsa da içinde bulunulan ay ve sonraki ay seçilebilir olsun
    const now = currentPeriod();
    set.add(now);
    const nowMonth = Number(now.slice(5, 7));
    if (nowMonth < 12) set.add(`${now.slice(0, 4)}-${String(nowMonth + 1).padStart(2, '0')}`);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [allFiles]);

  // Seçili komisyon dönemlerine karşılık gelen banka hareketleri (şirket bazlı para yatma kuralı)
  const bankTransactions = useMemo(() => {
    const targetPeriods = showAll ? availablePeriods : periods;
    if (targetPeriods.length === 0) return rawBankTransactions;
    const periodSet = new Set(targetPeriods);
    return rawBankTransactions.filter(t => {
      // Haftalık ödeyenler: dönem başından sonraki ayın ilk salısına kadar yatan ödemeler
      if (isWeeklyPayer(t.company_name)) {
        return targetPeriods.some(p => isInWeeklyPaymentWindow(t.transaction_date, p));
      }
      return periodSet.has(commissionPeriodForOffset(t.period, offsetFor(t.company_name)));
    });
  }, [rawBankTransactions, showAll, availablePeriods, periods, offsetByName, weeklyByName]);

  const years = useMemo(() => {
    const thisYear = Number(currentPeriod().slice(0, 4));
    return [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  }, []);

  const standardCommissionRecords = useMemo(
    () => commissionRecords.filter(c => !(c.source !== 'program' && isExtraCommissionRow(c))),
    [commissionRecords],
  );

  const extraCommissionRecords = useMemo(
    () => commissionRecords.filter(c => c.source !== 'program' && isExtraCommissionRow(c) && !/UN[İI]CO/i.test(c.company_name || '')),
    [commissionRecords],
  );

  const rows = useMemo(() => {
    const map = new Map();
    const ensure = (name, companyId) => {
      const key = name || 'Tanımsız';
      if (!map.has(key)) map.set(key, { name: key, companyId: companyId || null, belge: 0, extra: 0, program: 0, banka: 0 });
      const row = map.get(key);
      if (!row.companyId && companyId) row.companyId = companyId;
      return row;
    };

    standardCommissionRecords.forEach(c => {
      if (/UN[İI]CO/i.test(c.company_name || '')) return;
      const row = ensure(c.company_name, c.company_id);
      if (c.source === 'program') {
        row.program += toAmount(c.amount);
      } else {
        row.belge += toAmount(c.amount);
      }
    });

    extraCommissionRecords.forEach(c => {
      ensure(c.company_name, c.company_id).extra += toAmount(c.amount);
    });

    const periodFiles = allFiles.filter(
      f => f.source === 'belge' && f.status !== 'failed' && (showAll || periods.includes(f.period))
    );
    const filesByCompany = new Map();
    periodFiles.forEach(f => {
      const key = f.company_name || 'Tanımsız';
      const extractedRows = Array.isArray(f.extracted_table?.rows) ? f.extracted_table.rows : [];
      const nonExtraTotal = extractedRows.length > 0
        ? extractedRows.filter(r => !isExtraCommissionRow(r)).reduce((s, r) => s + toAmount(r.net ?? r.amount), 0)
        : toAmount(f.total_amount);
      filesByCompany.set(key, {
        companyId: f.company_id || null,
        total: (filesByCompany.get(key)?.total || 0) + nonExtraTotal,
      });
    });
    filesByCompany.forEach((info, key) => {
      const row = ensure(key, info.companyId);
      if (row.belge === 0 && info.total !== 0) {
        row.belge = info.total;
      }
    });

    bankTransactions.filter(t => t.amount > 0 && t.matched && t.company_name && !isNonCommissionOrPension(t)).forEach(t => {
      ensure(t.company_name, t.company_id).banka += toAmount(t.amount);
    });

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [standardCommissionRecords, extraCommissionRecords, bankTransactions, allFiles, showAll, periods]);

  // Ekstre dosyası → banka adı eşleşmesi (ReconciliationFile üzerinde saklanır)
  const bankNameByFile = useMemo(() => {
    const map = {};
    allFiles.forEach(f => {
      if (f.source !== 'banka' || !f.file_name || !f.bank_name) return;
      map[f.file_name] = f.bank_name;
    });
    return map;
  }, [allFiles]);

  // Şirket adı üzerine gelindiğinde gösterilecek banka ödemeleri (hangi banka, tarih, tutar)
  const bankDetailsByCompany = useMemo(() => {
    const map = {};
    bankTransactions
      .filter(t => t.amount > 0 && t.matched && t.company_name && !isNonCommissionOrPension(t))
      .forEach(t => {
        const key = t.company_name;
        if (!map[key]) map[key] = [];
        const d = String(t.transaction_date || '');
        map[key].push({
          source: bankSourceLabel(t.file_name, bankNameByFile[t.file_name]),
          amount: toAmount(t.amount),
          date: d,
          dateLabel: /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : (d || '-'),
        });
      });
    Object.values(map).forEach(list => list.sort((a, b) => b.date.localeCompare(a.date)));
    return map;
  }, [bankTransactions, bankNameByFile]);

  const companyOptions = useMemo(
    () => rows.map(r => r.name),
    [rows],
  );

  const filteredRows = useMemo(
    () => (selectedCompany === 'all' ? rows : rows.filter(r => r.name === selectedCompany)),
    [rows, selectedCompany],
  );

  const extraCommissionRows = useMemo(() => {
    const map = new Map();
    extraCommissionRecords.forEach(r => {
      const name = r.company_name || 'Tanımsız';
      if (selectedCompany !== 'all' && name !== selectedCompany) return;
      if (!map.has(name)) {
        map.set(name, { name, count: 0, istihsal: 0, iptal: 0, amount: 0, periodsSet: new Set(), labelsSet: new Set() });
      }
      const item = map.get(name);
      item.count += 1;
      item.istihsal += toAmount(r.istihsal);
      item.iptal += toAmount(r.iptal);
      item.amount += toAmount(r.amount);
      if (r.period) item.periodsSet.add(r.period);
      const label = (r.brans || r.note || 'Ek Komisyon').trim();
      if (label) item.labelsSet.add(label);
    });
    return [...map.values()]
      .map(item => ({
        name: item.name,
        count: item.count,
        istihsal: item.istihsal,
        iptal: item.iptal,
        amount: item.amount,
        periods: [...item.periodsSet].sort((a, b) => b.localeCompare(a)),
        labels: [...item.labelsSet],
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [extraCommissionRecords, selectedCompany]);

  const totals = useMemo(() => {
    const matchCompany = (name) => selectedCompany === 'all' || (name || 'Tanımsız') === selectedCompany;
    return {
      belge: filteredRows.reduce((sum, r) => sum + r.belge, 0),
      extra: filteredRows.reduce((sum, r) => sum + (r.extra || 0), 0),
      program: filteredRows.reduce((sum, r) => sum + r.program, 0),
      banka: filteredRows.reduce((sum, r) => sum + r.banka, 0),
      belgeCount: standardCommissionRecords.filter(c => c.source !== 'program' && !/UN[İI]CO/i.test(c.company_name || '') && matchCompany(c.company_name)).length,
      programCount: standardCommissionRecords.filter(c => c.source === 'program' && !/UN[İI]CO/i.test(c.company_name || '') && matchCompany(c.company_name)).length,
      bankaCount: bankTransactions.filter(t => t.amount > 0 && t.matched && t.company_name && !isNonCommissionOrPension(t) && matchCompany(t.company_name)).length,
    };
  }, [filteredRows, standardCommissionRecords, bankTransactions, selectedCompany]);

  const unmatchedBank = useMemo(
    () => bankTransactions.filter(t => !t.matched && !t.ignored && t.amount > 0),
    [bankTransactions],
  );

  const ignoredBank = useMemo(
    () => bankTransactions.filter(t => !t.matched && t.ignored && t.amount > 0),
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
    queryClient.invalidateQueries({ queryKey: ['commissionRecords'] });
    queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    toast.success(`${company.name} olarak eşleştirildi`);
  };

  const handleAssignBankTx = async (tx, companyId) => {
    const company = companies.find(c => c.id === companyId);
    if (!company || !tx?.id) return;
    await base44.entities.BankTransaction.update(tx.id, {
      company_id: company.id,
      company_name: company.name,
      matched: true,
      ignored: false,
    });
    queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    queryClient.invalidateQueries({ queryKey: ['financeBankTransactions'] });
    toast.success(`${company.name} olarak eşleştirildi`);
  };

  const handleIgnoreBankTx = async (tx) => {
    if (!tx?.id) return;
    await base44.entities.BankTransaction.update(tx.id, { ignored: true });
    queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    toast.success('Hareket komisyon dışı olarak gizlendi');
  };

  const handleBulkIgnoreBankTx = async (ids) => {
    if (!ids?.length) return;
    await base44.entities.BankTransaction.bulkUpdate(ids.map(id => ({ id, ignored: true })));
    queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    toast.success(`${ids.length} hareket gizlendi`);
  };

  const handleRestoreBankTx = async (tx) => {
    if (!tx?.id) return;
    await base44.entities.BankTransaction.update(tx.id, { ignored: false });
    queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    toast.success('Hareket geri alındı');
  };

  const isLoading = loadingCommissions || loadingBank;

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 w-full mx-auto">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const isCurrent = activeTab === tab.key;
          return (
            <Button
              key={tab.key}
              size="sm"
              variant={isCurrent ? 'default' : 'outline'}
              className="gap-1.5 h-8 text-xs font-semibold"
              onClick={() => setActiveTab(tab.key)}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </Button>
          );
        })}
      </div>

      {activeTab === 'belge' && (
        <SingleSourceUploadPage
          embedded
          initialPeriod={primaryPeriod}
          onSwitchToTable={() => setActiveTab('mutabakat')}
          source="belge"
          title="Şirket Komisyon Belgeleri"
          description="Şirketlerin aylık komisyon gider belgelerini yükleyin ve kontrol edin"
          icon={FileSpreadsheet}
        />
      )}

      {activeTab === 'program' && (
        <SingleSourceUploadPage
          embedded
          initialPeriod={primaryPeriod}
          onSwitchToTable={() => setActiveTab('mutabakat')}
          source="program"
          title="Program Üretim & Komisyonu"
          description="Diğer programdan alınan aylık komisyon listesini yükleyin ve kontrol edin"
          icon={Upload}
        />
      )}

      {activeTab === 'banka' && (
        <SingleSourceUploadPage
          embedded
          initialPeriod={primaryPeriod}
          onSwitchToTable={() => setActiveTab('mutabakat')}
          source="banka"
          title="Banka Hesap Hareketleri"
          description="Aylık banka hesap hareketlerini yükleyin ve kontrol edin"
          icon={Landmark}
        />
      )}

      {activeTab === 'kurallar' && (
        <PaymentRuleSettings companies={companies} period={primaryPeriod} />
      )}

      {activeTab === 'mutabakat' && (
        <>
          <PeriodSelector period={primaryPeriod} onChange={addPeriod} years={years} />

          {availablePeriods.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-muted-foreground mr-1">Komisyon Dönemi:</span>
                <Button
                  size="sm"
                  variant={showAll ? 'default' : 'outline'}
                  className="h-7 text-xs px-2.5 font-bold"
                  onClick={() => setShowAll(true)}
                >
                  Tüm Aylar Toplamı
                </Button>
                {availablePeriods.map(p => (
                  <Button
                    key={p}
                    size="sm"
                    variant={!showAll && periods.includes(p) ? 'default' : 'outline'}
                    className="h-7 text-xs px-2.5"
                    onClick={() => selectPeriod(p)}
                  >
                    {periodLabel(p)}
                  </Button>
                ))}
              </div>
              <div className="text-xs font-semibold px-2.5 py-1 rounded-md bg-primary/10 text-primary border border-primary/20">
                {showAll
                  ? 'Banka Tahsilatı: şirket bazlı yatma kuralı'
                  : selectedCompany === 'all'
                    ? `Komisyon: ${periodText} ↔ Banka Tahsilatı: şirket bazlı (aylık / haftalık)`
                    : isWeeklyPayer(selectedCompany)
                      ? `Komisyon: ${periodText} ↔ Banka Tahsilatı: haftalık (her Salı, son ödeme sonraki ayın ilk Salı'sı)`
                      : `Komisyon: ${periodText} ↔ Banka Tahsilatı: ${periods.map(p => periodLabel(shiftPeriod(p, offsetFor(selectedCompany)))).join(' + ')} (${offsetFor(selectedCompany) === 0 ? 'Aynı Ay' : `+${offsetFor(selectedCompany)} Ay`})`}
              </div>
            </div>
          )}

          {companyOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground mr-1">Şirket Filtresi:</span>
              <Button
                size="sm"
                variant={selectedCompany === 'all' ? 'default' : 'outline'}
                className="h-7 text-xs px-2.5 font-bold"
                onClick={() => setSelectedCompany('all')}
              >
                Tüm Şirketler ({companyOptions.length})
              </Button>
              {companyOptions.map(compName => (
                <Button
                  key={compName}
                  size="sm"
                  variant={selectedCompany === compName ? 'default' : 'outline'}
                  className="h-7 text-xs px-2.5"
                  onClick={() => setSelectedCompany(compName)}
                >
                  {compName}
                </Button>
              ))}
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : (
            <>
              <ReconciliationSummary
                totals={totals}
                formatTL={formatTL}
                onSelectType={(type) => {
                  const targetComp = selectedCompany === 'all' ? null : selectedCompany;
                  const bankPer = targetComp
                    ? periods.map(p => periodLabel(shiftPeriod(p, offsetFor(targetComp)))).join(' + ')
                    : 'şirket bazlı';
                  setDetailSelection({
                    companyName: targetComp,
                    type,
                    periodText: showAll
                      ? 'Tüm Aylar (Banka: şirket bazlı yatma kuralı)'
                      : `Komisyon: ${periodText} | Banka: ${bankPer}`,
                  });
                }}
              />
              <ReconciliationTable
                rows={filteredRows}
                bankDetailsByCompany={bankDetailsByCompany}
                totals={totals}
                formatTL={formatTL}
                companies={companies}
                companyOptions={companyOptions}
                selectedCompany={selectedCompany}
                onSelectCompanyFilter={setSelectedCompany}
                onAssignCompany={handleAssignCompany}
                onSelectCell={(sel) => {
                  const targetComp = sel.companyName ?? (selectedCompany === 'all' ? null : selectedCompany);
                  const bankPer = targetComp
                    ? periods.map(p => periodLabel(shiftPeriod(p, offsetFor(targetComp)))).join(' + ')
                    : 'şirket bazlı';
                  setDetailSelection({
                    companyName: targetComp,
                    type: sel.type,
                    periodText: showAll
                      ? 'Tüm Aylar (Banka: şirket bazlı yatma kuralı)'
                      : `Komisyon: ${periodText} | Banka: ${bankPer}`,
                  });
                }}
              />
              <ExtraCommissionTable
                rows={extraCommissionRows}
                formatTL={formatTL}
                onSelectCompany={(compName) => setDetailSelection({
                  companyName: compName ?? (selectedCompany === 'all' ? null : selectedCompany),
                  type: 'ek_komisyon',
                  periodText: showAll ? 'Tüm Aylar Toplamı' : periodText,
                })}
              />
              <UnmatchedBankList
                transactions={unmatchedBank}
                ignoredTransactions={ignoredBank}
                companies={companies}
                formatTL={formatTL}
                onAssignCompany={handleAssignBankTx}
                onIgnore={handleIgnoreBankTx}
                onBulkIgnore={handleBulkIgnoreBankTx}
                onRestore={handleRestoreBankTx}
              />
              <ReconciliationDetailDialog
                selection={detailSelection}
                onClose={() => setDetailSelection(null)}
                commissionRecords={detailSelection?.type === 'ek_komisyon' ? extraCommissionRecords : standardCommissionRecords}
                extraCommissionRecords={extraCommissionRecords}
                bankTransactions={bankTransactions}
                allFiles={allFiles}
                offsetByName={offsetByName}
                weeklyCompanies={weeklyByName}
                periods={periods}
                formatTL={formatTL}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}