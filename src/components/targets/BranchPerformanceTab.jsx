import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { calcTargetProgress, formatPrimTRY } from '@/lib/targetUtils';
import { Building2, Target as TargetIcon, TrendingUp } from 'lucide-react';

const pctColor = (pct) => {
  if (pct >= 100) return 'text-emerald-600';
  if (pct >= 75) return 'text-blue-600';
  if (pct >= 40) return 'text-amber-600';
  return 'text-red-600';
};

const barClass = (pct) => {
  if (pct >= 100) return '[&>div]:bg-emerald-500';
  if (pct >= 75) return '[&>div]:bg-blue-500';
  if (pct >= 40) return '[&>div]:bg-amber-500';
  return '[&>div]:bg-red-500';
};

// Şube bazlı toplam hedef & gerçekleşme özeti
export default function BranchPerformanceTab({ targets, records }) {
  const rows = useMemo(() => {
    const map = new Map();
    for (const t of targets) {
      if (!t.branch_id) continue;
      const prog = calcTargetProgress(t, records);
      if (!map.has(t.branch_id)) {
        map.set(t.branch_id, {
          branch_id: t.branch_id,
          branch_name: t.branch_name || '—',
          targetCount: 0, actualCount: 0,
          targetPremium: 0, actualPremium: 0,
          targetsN: 0,
        });
      }
      const row = map.get(t.branch_id);
      row.targetsN += 1;
      // Sadece adet hedefi olanlar adet gerçekleşmesine, sadece prim hedefi olanlar prim gerçekleşmesine katkı verir
      if (Number(t.target_count) > 0) {
        row.targetCount += Number(t.target_count);
        row.actualCount += prog.actualCount;
      }
      if (Number(t.target_premium) > 0) {
        row.targetPremium += Number(t.target_premium);
        row.actualPremium += prog.actualPremium;
      }
    }
    const list = Array.from(map.values()).map(r => {
      const countPct = r.targetCount > 0 ? (r.actualCount / r.targetCount) * 100 : null;
      const premiumPct = r.targetPremium > 0 ? (r.actualPremium / r.targetPremium) * 100 : null;
      const pcts = [countPct, premiumPct].filter(p => p !== null);
      const overallPct = pcts.length ? pcts.reduce((s, p) => s + p, 0) / pcts.length : 0;
      return { ...r, countPct, premiumPct, overallPct };
    });
    list.sort((a, b) => b.overallPct - a.overallPct);
    return list;
  }, [targets, records]);

  if (rows.length === 0) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        <TrendingUp className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p>Gösterilecek şube performansı yok</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {rows.map(r => (
        <Card key={r.branch_id} className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-primary shrink-0" />
              <span className="font-semibold truncate">{r.branch_name}</span>
            </div>
            <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1">
              <TargetIcon className="w-3 h-3" /> {r.targetsN} hedef
            </span>
          </div>

          <div className="mb-3">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-muted-foreground">Genel Performans</span>
              <span className={`font-bold ${pctColor(r.overallPct)}`}>%{Math.round(r.overallPct)}</span>
            </div>
            <Progress value={Math.min(r.overallPct, 100)} className={`h-2 ${barClass(r.overallPct)}`} />
          </div>

          {r.targetCount > 0 && (
            <div className="mb-2.5">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-muted-foreground">Adet</span>
                <span className="font-medium">
                  {r.actualCount} / {r.targetCount}
                  <span className={`ml-1 ${pctColor(r.countPct)}`}>%{Math.round(r.countPct)}</span>
                </span>
              </div>
              <Progress value={Math.min(r.countPct, 100)} className={`h-1.5 ${barClass(r.countPct)}`} />
            </div>
          )}

          {r.targetPremium > 0 && (
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-muted-foreground">Prim</span>
                <span className="font-medium">
                  {formatPrimTRY(r.actualPremium)} / {formatPrimTRY(r.targetPremium)}
                  <span className={`ml-1 ${pctColor(r.premiumPct)}`}>%{Math.round(r.premiumPct)}</span>
                </span>
              </div>
              <Progress value={Math.min(r.premiumPct, 100)} className={`h-1.5 ${barClass(r.premiumPct)}`} />
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}