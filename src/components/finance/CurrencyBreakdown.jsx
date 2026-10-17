import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { getPrimTRY, parseTurkishNumber } from '@/lib/utils';

const SYMBOLS = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };

export default function CurrencyBreakdown({ records, formatPrim, mask }) {
  const rows = useMemo(() => {
    const map = {};
    records.forEach(r => {
      if (r.extraction_status !== 'completed') return;
      const data = r.extracted_data || {};
      const cur = String(data.para_birimi || 'TRY').trim().toUpperCase() || 'TRY';
      if (!map[cur]) map[cur] = { cur, count: 0, native: 0, tryTotal: 0 };
      map[cur].count += 1;
      map[cur].native += parseTurkishNumber(data['brüt_prim'] ?? data['prim'] ?? 0);
      map[cur].tryTotal += getPrimTRY(r);
    });
    return Object.values(map).sort((a, b) => b.tryTotal - a.tryTotal);
  }, [records]);

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Para Birimi Dağılımı</h3>

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Bu dönem için kayıt yok.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {rows.map(row => {
              const nativeText = `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(row.native)} ${SYMBOLS[row.cur] || row.cur}`;
              return (
                <div key={row.cur} className="rounded-xl border border-border bg-card p-3 space-y-1">
                  <p className="font-bold text-foreground text-sm">{row.cur}</p>
                  <p className="text-base font-extrabold text-primary tabular-nums">{mask(nativeText)}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {mask(row.count.toLocaleString('tr-TR'))} kayıt
                    {row.cur !== 'TRY' && ` · ₺ karşılığı ${mask(formatPrim(row.tryTotal))}`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}