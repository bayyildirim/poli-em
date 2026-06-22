import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Target, Calendar, Building2, Tag, Pencil, Trash2, Users } from 'lucide-react';
import { calcTargetProgress, getTargetStatus, formatPrimTRY } from '@/lib/targetUtils';
import DaysRemainingBadge from '@/components/targets/DaysRemainingBadge';

const colorMap = {
  emerald: 'bg-emerald-500',
  blue: 'bg-blue-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  slate: 'bg-slate-400',
};
const badgeMap = {
  emerald: 'bg-emerald-100 text-emerald-700',
  blue: 'bg-blue-100 text-blue-700',
  amber: 'bg-amber-100 text-amber-700',
  red: 'bg-red-100 text-red-700',
  slate: 'bg-muted/40 text-slate-600',
};

export default function TargetProgressCard({ target, records, isAdmin, onEdit, onDelete }) {
  const prog = calcTargetProgress(target, records);
  const status = getTargetStatus(prog.overallPct, target.end_date, prog.allComplete);

  const fmtDate = (s) => s ? new Date(s + 'T00:00:00').toLocaleDateString('tr-TR') : '—';

  return (
    <Card className="border border-border/60 shadow-sm bg-card overflow-hidden">
      <div className={`h-1 w-full ${colorMap[status.color]}`} />
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-primary shrink-0" />
              <h3 className="font-bold text-foreground truncate">{target.title || target.branch_name}</h3>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{target.branch_name}</p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <Badge className={`${badgeMap[status.color]}`}>{status.label}</Badge>
            <DaysRemainingBadge endDate={target.end_date} />
          </div>
        </div>

        {/* Kapsam */}
        <div className="flex flex-wrap gap-2 text-xs">
          {target.company_name && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
              <Building2 className="w-3 h-3" /> {target.company_name}
            </span>
          )}
          {target.main_category && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
              <Tag className="w-3 h-3" /> {target.main_category}
            </span>
          )}
          {target.product_code && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
              <Tag className="w-3 h-3" /> Kod: {target.product_code}
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
            <Calendar className="w-3 h-3" /> {fmtDate(target.start_date)} – {fmtDate(target.end_date)}
          </span>
          {target.allow_comparison && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/40 text-blue-600">
              <Users className="w-3 h-3" /> Kıyas açık
            </span>
          )}
        </div>

        {/* İlerleme: Adet */}
        {target.target_count > 0 && (
          <div>
            <div className="flex items-center justify-between text-sm mb-1">
              <span className="text-muted-foreground">Adet</span>
              <span className="font-semibold tabular-nums">
                {prog.actualCount} / {target.target_count}
                <span className="text-muted-foreground ml-1">(%{(prog.countPct || 0).toFixed(0)})</span>
              </span>
            </div>
            <Progress value={Math.min(prog.countPct || 0, 100)} className="h-2" />
          </div>
        )}

        {/* İlerleme: Prim */}
        {target.target_premium > 0 && (
          <div>
            <div className="flex items-center justify-between text-sm mb-1">
              <span className="text-muted-foreground">Brüt Prim</span>
              <span className="font-semibold tabular-nums">
                {formatPrimTRY(prog.actualPremium)} / {formatPrimTRY(target.target_premium)}
                <span className="text-muted-foreground ml-1">(%{(prog.premiumPct || 0).toFixed(0)})</span>
              </span>
            </div>
            <Progress value={Math.min(prog.premiumPct || 0, 100)} className="h-2" />
          </div>
        )}

        {isAdmin && (
          <div className="flex gap-2 pt-1">
            <Button variant="outline" size="sm" className="gap-1.5 flex-1" onClick={() => onEdit(target)}>
              <Pencil className="w-3.5 h-3.5" /> Düzenle
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={() => onDelete(target)}>
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}