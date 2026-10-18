import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useEffect } from 'react';
import {
  bankPeriodForCommission,
  commissionPeriodForBank,
  currentPeriod,
  isExtraCommissionRow,
  isSameMonthPayer,
  nextPeriod,
  periodLabel,
  toAmount,
} from '@/lib/reconciliationUtils';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PeriodSelector from '@/components/reconciliation/PeriodSelector';
import ReconciliationSummary from '@/components/reconciliation/ReconciliationSummary';
import ReconciliationTable from '@/components/reconciliation/ReconciliationTable';
import ExtraCommissionTable from '@/components/reconciliation/ExtraCommissionTable';
import ReconciliationDetailDialog from '@/components/reconciliation/ReconciliationDetailDialog';
import UnmatchedBankList from '@/components/reconciliation/UnmatchedBankList';

export default function CommissionReconciliation() {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(currentPeriod());
  const [didAutoSelectPeriod, setDidAutoSelectPeriod] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState('all');
  const [detailSelection, setDetailSelection] = useState(null);
  const selectPeriod = (p) => { setShowAll(false); setPeriod(p); };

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
    queryKey: ['commissionRecords', showAll ? 'all' : period],
    queryFn: () => showAll
      ? base44.entities.CommissionRecord.filter({}, '-created_date', 5000)
      : base44.entities.CommissionRecord.filter({ period }, '-created_date', 500),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const bankTargetPeriod = useMemo(() => nextPeriod(period), [period]);

  const { data: rawBankTransactions = [], isLoading: loadingBank } = useQuery({
    queryKey: ['bankTransactions', showAll ? 'all' : `${period}_${bankTargetPeriod}`],
    queryFn: () => showAll
      ? base44.entities.BankTransaction.filter({}, '-transaction_date', 5000)
      : base44.entities.BankTransaction.filter({ period: { $in: [period, bankTargetPeriod] } }, '-transaction_date', 1000),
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
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [allFiles]);

  // Seçili komisyon dönemlerine karşılık gelen banka hareketleri (Türkiye Sigorta aynı ay, diğer şirketler +1 sonraki ay)
  const bankTransactions = useMemo(() => {
    if (!showAll) {
      return rawBankTransactions.filter(t => commissionPeriodForBank(t.period, t.company_name) === period);
    }
    if (availablePeriods.length === 0) return rawBankTransactions;
    const commPeriodSet = new Set(availablePeriods);
    return rawBankTransactions.filter(t => commPeriodSet.has(commissionPeriodForBank(t.period, t.company_name)));
  }, [rawBankTransactions, showAll, availablePeriods, period]);

  useEffect(() => {
    if (!didAutoSelectPeriod && availablePeriods.length > 0 && !availablePeriods.includes(period)) {
      setPeriod(availablePeriods[0]);
      setDidAutoSelectPeriod(true);
    }
  }, [availablePeriods, didAutoSelectPeriod, period]);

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
      if (!map.has(key)) map.set(key, { name: key, companyId: companyId || null, belge: 0, program: 0, banka: 0 });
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

    const periodFiles = allFiles.filter(
      f => f.source === 'belge' && f.status !== 'failed' && (showAll || f.period === period)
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

    bankTransactions.filter(t => t.amount > 0 && t.matched && t.company_name).forEach(t => {
      ensure(t.company_name, t.company_id).banka += toAmount(t.amount);
    });

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [standardCommissionRecords, bankTransactions, allFiles, showAll, period]);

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
      program: filteredRows.reduce((sum, r) => sum + r.program, 0),
      banka: filteredRows.reduce((sum, r) => sum + r.banka, 0),
      belgeCount: standardCommissionRecords.filter(c => c.source !== 'program' && !/UN[İI]CO/i.test(c.company_name || '') && matchCompany(c.company_name)).length,
      programCount: standardCommissionRecords.filter(c => c.source === 'program' && !/UN[İI]CO/i.test(c.company_name || '') && matchCompany(c.company_name)).length,
      bankaCount: bankTransactions.filter(t => t.amount > 0 && t.matched && t.company_name && matchCompany(t.company_name)).length,
    };
  }, [filteredRows, standardCommissionRecords, bankTransactions, selectedCompany]);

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
    queryClient.invalidateQueries({ queryKey: ['commissionRecords'] });
    queryClient.invalidateQueries({ queryKey: ['bankTransactions'] });
    toast.success(`${company.name} olarak eşleştirildi`);
  };

  const isLoading = loadingCommissions || loadingBank;

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 w-full mx-auto">
      <PeriodSelector period={period} onChange={selectPeriod} years={years} />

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
                variant={!showAll && p === period ? 'default' : 'outline'}
                className="h-7 text-xs px-2.5"
                onClick={() => selectPeriod(p)}
              >
                {periodLabel(p)}
              </Button>
            ))}
          </div>
          <div className="text-xs font-semibold px-2.5 py-1 rounded-md bg-primary/10 text-primary border border-primary/20">
            {showAll
              ? 'Banka Tahsilatı: +1 Sonraki Ay (Türkiye Sigorta: Aynı Ay)'
              : isSameMonthPayer(selectedCompany)
                ? `Komisyon: ${periodLabel(period)} ↔ Banka Tahsilatı: ${periodLabel(period)} (Aynı Ay)`
                : `Komisyon: ${periodLabel(period)} ↔ Banka Tahsilatı: ${periodLabel(bankTargetPeriod)} (+1 Ay • Türkiye Sigorta: ${periodLabel(period)})`}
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
              const bankPer = bankPeriodForCommission(period, targetComp);
              setDetailSelection({
                companyName: targetComp,
                type,
                periodText: showAll
                  ? 'Tüm Aylar (Banka +1 Ay • Türkiye Sigorta: Aynı Ay)'
                  : `Komisyon: ${periodLabel(period)} | Banka: ${periodLabel(bankPer)}`,
              });
            }}
          />
          <ReconciliationTable
            rows={filteredRows}
            totals={totals}
            formatTL={formatTL}
            companies={companies}
            companyOptions={companyOptions}
            selectedCompany={selectedCompany}
            onSelectCompanyFilter={setSelectedCompany}
            onAssignCompany={handleAssignCompany}
            onSelectCell={(sel) => {
              const targetComp = sel.companyName ?? (selectedCompany === 'all' ? null : selectedCompany);
              const bankPer = bankPeriodForCommission(period, targetComp);
              setDetailSelection({
                companyName: targetComp,
                type: sel.type,
                periodText: showAll
                  ? 'Tüm Aylar (Banka +1 Ay • Türkiye Sigorta: Aynı Ay)'
                  : `Komisyon: ${periodLabel(period)} | Banka: ${periodLabel(bankPer)}`,
              });
            }}
          />
          <ExtraCommissionTable
            rows={extraCommissionRows}
            formatTL={formatTL}
            onSelectCompany={(compName) => setDetailSelection({
              companyName: compName ?? (selectedCompany === 'all' ? null : selectedCompany),
              type: 'ek_komisyon',
              periodText: showAll ? 'Tüm Aylar Toplamı' : periodLabel(period),
            })}
          />
          <UnmatchedBankList transactions={unmatchedBank} formatTL={formatTL} />
          <ReconciliationDetailDialog
            selection={detailSelection}
            onClose={() => setDetailSelection(null)}
            commissionRecords={detailSelection?.type === 'ek_komisyon' ? extraCommissionRecords : standardCommissionRecords}
            bankTransactions={bankTransactions}
            allFiles={allFiles}
            formatTL={formatTL}
          />
        </>
      )}
    </div>
  );
}