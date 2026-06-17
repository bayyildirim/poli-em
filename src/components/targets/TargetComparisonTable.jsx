import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Trophy } from 'lucide-react';
import { calcTargetProgress } from '@/lib/targetUtils';

// Aynı kapsamdaki (şirket + ana tür + tarih) tüm şube hedeflerini gerçekleşme yüzdesine göre sıralar.
export default function TargetComparisonTable({ target, allTargets, records }) {
  const rows = useMemo(() => {
    // Benzer kapsamdaki hedefler: aynı tarih aralığı + aynı şirket + aynı ana tür
    const peers = allTargets.filter(t =>
      t.start_date === target.start_date &&
      t.end_date === target.end_date &&
      (t.company_id || '') === (target.company_id || '') &&
      (t.main_category || '') === (target.main_category || '')
    );
    return peers
      .map(t => {
        const prog = calcTargetProgress(t, records);
        return { id: t.id, name: t.branch_name, pct: prog.overallPct, count: prog.actualCount, premium: prog.actualPremium, isMe: t.id === target.id };
      })
      .sort((a, b) => b.pct - a.pct)
      .map((r, i) => ({ ...r, rank: i + 1 }));
  }, [target, allTargets, records]);

  if (rows.length <= 1) return null;

  return (
    <Card className="border border-border/60 shadow-sm bg-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-500" /> Şube Kıyaslaması
        </CardTitle>
        <p className="text-xs text-muted-foreground">Aynı kapsamdaki hedeflerde şube sıralaması</p>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground uppercase">
                <th className="text-center py-2 px-4 w-12">#</th>
                <th className="text-left py-2 px-4">Şube</th>
                <th className="text-right py-2 px-4">Gerçekleşme</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {rows.map(r => (
                <tr key={r.id} className={r.isMe ? 'bg-primary/5 font-semibold' : ''}>
                  <td className="text-center py-2.5 px-4">
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                      r.rank === 1 ? 'bg-amber-100 text-amber-700' : r.rank === 2 ? 'bg-slate-100 text-slate-600' : r.rank === 3 ? 'bg-orange-100 text-orange-700' : 'text-muted-foreground'
                    }`}>{r.rank}</span>
                  </td>
                  <td className="py-2.5 px-4">{r.name}{r.isMe && <span className="text-primary ml-1">(Siz)</span>}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-24 h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(r.pct, 100)}%` }} />
                      </div>
                      <span className="font-bold w-12 text-right">%{r.pct.toFixed(0)}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}