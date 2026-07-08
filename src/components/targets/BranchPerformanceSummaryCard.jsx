import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { calcTargetProgress, formatPrimTRY } from '@/lib/targetUtils';
import { TrendingUp } from 'lucide-react';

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

// Hedef kartlarının yanında gösterilen kompakt şube toplam performans özeti
export default function BranchPerformanceSummaryCard({ targets, records }) {
  const summary = useMemo(() => {
    let targetCount = 0, actualCount = 0, targetPremium = 0, actualPremium = 0;
    for (const t of targets) {
      const prog = calcTargetProgress(t, records);
      if (Number(t.target_count) > 0) {
        targetCount += Number(t.target_count);
        actualCount += prog.actualCount;
      }
      if (Number(t.target_premium) > 0) {
        targetPremium += Number(t.target_premium);
        actualPremium += prog.actualPremium;
      }
    }
    const countPct = targetCount > 0 ? (actualCount / targetCount) * 100 : null;
    const premiumPct = targetPremium > 0 ? (actualPremium / targetPremium) * 100 : null;
    const pcts = [countPct, premiumPct].filter(p => p !== null);
    const overallPct = pcts.length ? pcts.reduce((s, p) => s + p, 0) / pcts.length : 0;
    return { targetCount, actualCount, targetPremium, actualPremium, countPct, premiumPct, overallPct, targetsN: targets.length };
  }, [targets, records]);

  return (
    <Card className="p-4 flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <TrendingUp className="w-4 h-4 text-primary shrink-0" />
          <span className="font-semibold truncate">Genel Performansım</span>
        </div>
        <span className="text-xs text-muted-foreground shrink-0">{summary.targetsN} hedef</span>
      </div>

      <div className="mb-3">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-muted-foreground">Genel</span>
          <span className={`font-bold ${pctColor(summary.overallPct)}`}>%{Math.round(summary.overallPct)}</span>
        </div>
        <Progress value={Math.min(summary.overallPct, 100)} className={`h-2 ${barClass(summary.overallPct)}`} />
      </div>

      {summary.targetCount > 0 && (
        <div className="mb-2.5">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-muted-foreground">Adet</span>
            <span className="font-medium">
              {summary.actualCount} / {summary.targetCount}
              <span className={`ml-1 ${pctColor(summary.countPct)}`}>%{Math.round(summary.countPct)}</span>
            </span>
          </div>
          <Progress value={Math.min(summary.countPct, 100)} className={`h-1.5 ${barClass(summary.countPct)}`} />
        </div>
      )}

      {summary.targetPremium > 0 && (
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-muted-foreground">Prim</span>
            <span className="font-medium">
              {formatPrimTRY(summary.actualPremium)} / {formatPrimTRY(summary.targetPremium)}
              <span className={`ml-1 ${pctColor(summary.premiumPct)}`}>%{Math.round(summary.premiumPct)}</span>
            </span>
          </div>
          <Progress value={Math.min(summary.premiumPct, 100)} className={`h-1.5 ${barClass(summary.premiumPct)}`} />
        </div>
      )}
    </Card>
  );
}