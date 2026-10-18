import { Card, CardContent } from '@/components/ui/card';
import { Sparkles } from 'lucide-react';
import { periodLabel } from '@/lib/reconciliationUtils';

export default function ExtraCommissionTable({ rows = [], formatTL, onSelectCompany }) {
  if (rows.length === 0) return null;

  const totals = rows.reduce(
    (acc, r) => ({
      count: acc.count + r.count,
      istihsal: acc.istihsal + r.istihsal,
      iptal: acc.iptal + r.iptal,
      amount: acc.amount + r.amount,
    }),
    { count: 0, istihsal: 0, iptal: 0, amount: 0 },
  );

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">
              Şirket Bazlı Ek Komisyonlar (Mutabakat Dışı)
            </h3>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Komisyon gider belgelerindeki ek / ödül komisyonları mutabakat toplamlarından çıkarılarak burada listelenir
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-xs uppercase text-muted-foreground">
                <th className="text-left px-2 py-2">Şirket</th>
                <th className="text-left px-2 py-2">Dönemler</th>
                <th className="text-left px-2 py-2">Ek Komisyon Açıklaması</th>
                <th className="text-center px-2 py-2">Satır</th>
                <th className="text-right px-2 py-2">İstihsal</th>
                <th className="text-right px-2 py-2">İptal</th>
                <th className="text-right px-2 py-2">Net Ek Komisyon</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr
                  key={row.name}
                  onClick={() => onSelectCompany && onSelectCompany(row.name)}
                  className="hover:bg-muted/20 cursor-pointer transition-colors"
                  title={`${row.name} - Ek Komisyon detayını aç`}
                >
                  <td className="px-2 py-2 font-semibold text-foreground hover:text-primary hover:underline">
                    {row.name}
                  </td>
                  <td className="px-2 py-2 text-xs text-muted-foreground">
                    {row.periods.map(periodLabel).join(', ')}
                  </td>
                  <td className="px-2 py-2 text-xs font-medium">
                    {row.labels.join(', ')}
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums text-xs">
                    {row.count}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatTL(row.istihsal)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-red-600">
                    {formatTL(row.iptal)}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums font-bold text-amber-700 hover:underline">
                    {formatTL(row.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr
                onClick={() => onSelectCompany && onSelectCompany(null)}
                className="font-bold text-foreground cursor-pointer hover:bg-primary/10"
              >
                <td colSpan={3} className="px-2 py-2 hover:text-primary hover:underline">
                  TOPLAM EK KOMİSYON ({rows.length} şirket)
                </td>
                <td className="px-2 py-2 text-center tabular-nums">{totals.count}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatTL(totals.istihsal)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-red-600">{formatTL(totals.iptal)}</td>
                <td className="px-2 py-2 text-right tabular-nums text-amber-700 hover:underline">{formatTL(totals.amount)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}