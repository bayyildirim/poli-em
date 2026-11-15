import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Coins, Sparkles, Landmark, Percent, ArrowRight } from 'lucide-react';
import { commissionPeriodForBank, foldTr, isExtraCommissionRow, toAmount } from '@/lib/reconciliationUtils';

const isNonCommissionOrPension = (t) => {
  const d = foldTr(t.description || '');
  const c = foldTr(t.company_name || '');
  return d.includes('YASAM') || d.includes('EMEKLILIK') || d.includes('BES PES') || c.includes('YASAM') || c.includes('EMEKLILIK');
};

export default function FinanceCommissionSection({
  filterYear,
  filterMonth,
  selectedBranch,
  companyRows = [],
  totalPrim = 0,
  formatPrim,
  mask,
}) {
  const { data: commissionRecords = [] } = useQuery({
    queryKey: ['financeCommissionRecords'],
    queryFn: () => base44.entities.CommissionRecord.filter({}, '-created_date', 5000),
  });

  const { data: bankTransactions = [] } = useQuery({
    queryKey: ['financeBankTransactions'],
    queryFn: () => base44.entities.BankTransaction.filter({ matched: true, amount: { $gt: 0 } }, '-transaction_date', 5000),
  });

  const periodMatch = (period) => {
    if (!period || !/^\d{4}-\d{2}$/.test(period)) return false;
    const [y, m] = period.split('-').map(Number);
    if (filterYear !== 'all' && y !== Number(filterYear)) return false;
    if (filterMonth !== 'all' && (m - 1) !== Number(filterMonth)) return false;
    return true;
  };

  const summary = useMemo(() => {
    const filteredComms = commissionRecords.filter(c => periodMatch(c.period) && !/UN[İI]CO/i.test(c.company_name || ''));
    const activeCommPeriods = new Set(filteredComms.map(c => c.period));

    const filteredBanks = bankTransactions.filter(t => {
      if (isNonCommissionOrPension(t)) return false;
      const commPer = commissionPeriodForBank(t.period, t.company_name);
      if (filterYear === 'all' && filterMonth === 'all') {
        return activeCommPeriods.size === 0 || activeCommPeriods.has(commPer);
      }
      return periodMatch(commPer);
    });

    const map = new Map();
    const ensure = (name) => {
      const k = name || 'Tanımsız';
      if (!map.has(k)) map.set(k, { name: k, prim: 0, count: 0, belge: 0, program: 0, extra: 0, banka: 0 });
      return map.get(k);
    };

    companyRows.forEach(r => {
      const item = ensure(r.name);
      item.prim += r.prim;
      item.count += r.count;
    });

    filteredComms.forEach(c => {
      const item = ensure(c.company_name);
      const amt = toAmount(c.amount);
      if (c.source === 'program') {
        item.program += amt;
      } else if (isExtraCommissionRow(c)) {
        item.extra += amt;
      } else {
        item.belge += amt;
      }
    });

    filteredBanks.forEach(t => {
      ensure(t.company_name).banka += toAmount(t.amount);
    });

    const mergedRows = [...map.values()]
      .map(r => {
        const stdComm = r.belge > 0 ? r.belge : r.program;
        const totalComm = stdComm + r.extra;
        const rate = r.prim > 0 && totalComm > 0 ? (totalComm / r.prim) * 100 : null;
        return { ...r, stdComm, totalComm, rate };
      })
      .filter(r => r.prim !== 0 || r.totalComm !== 0 || r.banka !== 0)
      .sort((a, b) => (b.totalComm || b.prim) - (a.totalComm || a.prim));

    const stdTotal = mergedRows.reduce((s, r) => s + r.stdComm, 0);
    const extraTotal = mergedRows.reduce((s, r) => s + r.extra, 0);
    const netCommTotal = stdTotal + extraTotal;
    const bankTotal = mergedRows.reduce((s, r) => s + r.banka, 0);
    const commRate = totalPrim > 0 && netCommTotal > 0 ? (netCommTotal / totalPrim) * 100 : 0;
    const collectionRate = netCommTotal > 0 ? (bankTotal / netCommTotal) * 100 : 0;

    return { mergedRows, stdTotal, extraTotal, netCommTotal, bankTotal, commRate, collectionRate };
  }, [commissionRecords, bankTransactions, companyRows, totalPrim, filterYear, filterMonth]);

  if (summary.netCommTotal === 0 && summary.bankTotal === 0) return null;

  const branchFiltered = selectedBranch !== 'all';

  const kpis = [
    { label: 'Toplam Komisyon Geliri', value: formatPrim(summary.netCommTotal), hint: branchFiltered ? 'Acente geneli (belge+ek)' : `Standart: ${mask(formatPrim(summary.stdTotal))}`, icon: Coins, cls: 'text-primary' },
    { label: 'Ek / Ödül Komisyonu', value: formatPrim(summary.extraTotal), hint: 'Belge ek komisyonları', icon: Sparkles, cls: 'text-amber-600' },
    { label: 'Banka Komisyon Tahsilatı', value: formatPrim(summary.bankTotal), hint: summary.netCommTotal > 0 ? `Tahsilat oranı: %${summary.collectionRate.toFixed(1)}` : 'Gelen komisyonlar', icon: Landmark, cls: 'text-emerald-600' },
    { label: 'Ort. Komisyon Oranı', value: !branchFiltered && summary.commRate > 0 ? `%${summary.commRate.toFixed(2)}` : '—', hint: branchFiltered ? 'Şube filtresinde hesaplanmaz' : 'Toplam komisyon / brüt prim', icon: Percent, cls: 'text-primary' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Komisyon & Tahsilat Özeti {branchFiltered ? '(Acente Geneli)' : ''}
          </h2>
        </div>
        <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
          <Link to="/commission-reconciliation">
            Komisyon Mutabakatına Git <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {kpis.map(({ label, value, hint, icon: Icon, cls }) => (
          <Card key={label} className="border border-border shadow-sm">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</p>
                  <div className={`text-lg sm:text-xl font-extrabold mt-1 tabular-nums ${cls}`}>{mask(value)}</div>
                  <p className="text-xs text-muted-foreground mt-1 truncate">{hint}</p>
                </div>
                <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {!branchFiltered && summary.mergedRows.length > 0 && (
        <Card className="border border-border shadow-sm">
          <CardContent className="p-4 space-y-3">
            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">
              Şirket Bazlı Prim, Komisyon ve Tahsilat Karşılaştırması
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-xs sm:text-sm">
                <thead>
                  <tr className="text-xs uppercase text-muted-foreground">
                    <th className="text-left px-2.5 py-2">Şirket</th>
                    <th className="text-right px-2.5 py-2">Brüt Prim</th>
                    <th className="text-right px-2.5 py-2">Standart Komisyon</th>
                    <th className="text-right px-2.5 py-2">Ek Komisyon</th>
                    <th className="text-right px-2.5 py-2">Toplam Komisyon</th>
                    <th className="text-right px-2.5 py-2">Komisyon %</th>
                    <th className="text-right px-2.5 py-2">Banka Tahsilatı</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.mergedRows.map(r => (
                    <tr key={r.name} className="hover:bg-muted/20">
                      <td className="px-2.5 py-2 font-semibold text-foreground">{r.name}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{mask(formatPrim(r.prim))}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{mask(formatPrim(r.stdComm))}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-amber-700">{r.extra ? mask(formatPrim(r.extra)) : '-'}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums font-bold text-primary">{mask(formatPrim(r.totalComm))}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums font-medium">{r.rate ? mask(`%${r.rate.toFixed(1)}`) : '-'}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums font-semibold text-emerald-700">{r.banka ? mask(formatPrim(r.banka)) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}