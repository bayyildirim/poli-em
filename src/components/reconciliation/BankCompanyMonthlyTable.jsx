import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MONTHS } from '@/lib/reconciliationUtils';
import { Landmark, Loader2 } from 'lucide-react';

const formatTL = (value) =>
  `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)} ₺`;

export default function BankCompanyMonthlyTable({ selectedYear }) {
  const activeYear = String(selectedYear || new Date().getFullYear());

  const { data: bankTransactions = [], isLoading } = useQuery({
    queryKey: ['bankTransactionsForMatrix', activeYear],
    queryFn: () => base44.entities.BankTransaction.filter({ matched: true }, '-transaction_date', 2000),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { companyRows, monthTotals, grandTotal, totalCount } = useMemo(() => {
    const incoming = bankTransactions.filter(
      t => t.matched && t.company_name && Number(t.amount) > 0 && String(t.period || '').startsWith(`${activeYear}-`)
    );

    const companyMap = new Map();
    const mTotals = Array(12).fill(0);
    let gTotal = 0;

    incoming.forEach(t => {
      const name = t.company_name;
      const monthIdx = Number(String(t.period || '').slice(5, 7)) - 1;
      const amt = Number(t.amount) || 0;
      if (monthIdx < 0 || monthIdx > 11) return;

      if (!companyMap.has(name)) {
        companyMap.set(name, { name, months: Array(12).fill(0), counts: Array(12).fill(0), total: 0, count: 0 });
      }
      const row = companyMap.get(name);
      row.months[monthIdx] += amt;
      row.counts[monthIdx] += 1;
      row.total += amt;
      row.count += 1;
      mTotals[monthIdx] += amt;
      gTotal += amt;
    });

    const sorted = [...companyMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    return { companyRows: sorted, monthTotals: mTotals, grandTotal: gTotal, totalCount: incoming.length };
  }, [bankTransactions, activeYear]);

  return (
    <Card className="border border-border shadow-sm bg-card">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary" />
              Şirket Bazında Aylık Gelen Komisyon Tablosu ({activeYear})
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Banka hesap hareketlerinden tespit edilen sigorta şirketi komisyon ödemelerinin aylık dağılımı
            </p>
          </div>
          {companyRows.length > 0 && (
            <div className="text-xs sm:text-sm font-semibold bg-primary/10 text-primary px-3 py-1 rounded-md">
              {companyRows.length} Şirket • {totalCount} Ödeme • Toplam: <span className="tabular-nums font-bold">{formatTL(grandTotal)}</span>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-3 md:p-6 pt-0 md:pt-0">
        {isLoading ? (
          <div className="flex items-center justify-center h-24">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : companyRows.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">
            {activeYear} yılı için sigorta şirketlerinden gelen komisyon ödemesi bulunamadı.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-xs">
              <thead>
                <tr className="uppercase text-muted-foreground bg-muted/40">
                  <th className="text-left px-2.5 py-2 whitespace-nowrap">Sigorta Şirketi</th>
                  {MONTHS.map(m => (
                    <th key={m} className="text-right px-2 py-2 whitespace-nowrap">{m}</th>
                  ))}
                  <th className="text-right px-2.5 py-2 whitespace-nowrap bg-primary/10 text-primary">Yıllık Toplam</th>
                </tr>
              </thead>
              <tbody>
                {companyRows.map(row => (
                  <tr key={row.name} className="hover:bg-muted/20">
                    <td className="px-2.5 py-2 font-bold text-foreground whitespace-nowrap">
                      {row.name}
                      <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">({row.count} işlem)</span>
                    </td>
                    {row.months.map((val, idx) => (
                      <td
                        key={idx}
                        className={`px-2 py-2 text-right tabular-nums whitespace-nowrap ${
                          val > 0 ? 'font-semibold text-emerald-700' : 'text-muted-foreground/40'
                        }`}
                        title={val > 0 ? `${row.name} - ${MONTHS[idx]} ${activeYear}: ${row.counts[idx]} ödeme` : undefined}
                      >
                        {val > 0 ? formatTL(val) : '-'}
                      </td>
                    ))}
                    <td className="px-2.5 py-2 text-right tabular-nums font-bold text-primary whitespace-nowrap bg-primary/5">
                      {formatTL(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold bg-muted/40 text-foreground">
                  <td className="px-2.5 py-2 whitespace-nowrap">AYLIK TOPLAM ({companyRows.length} Şirket)</td>
                  {monthTotals.map((val, idx) => (
                    <td
                      key={idx}
                      className={`px-2 py-2 text-right tabular-nums whitespace-nowrap ${
                        val > 0 ? 'text-primary' : 'text-muted-foreground/40'
                      }`}
                    >
                      {val > 0 ? formatTL(val) : '-'}
                    </td>
                  ))}
                  <td className="px-2.5 py-2 text-right tabular-nums text-primary whitespace-nowrap bg-primary/10">
                    {formatTL(grandTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}