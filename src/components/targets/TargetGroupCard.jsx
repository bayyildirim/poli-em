import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Target, Calendar, Building2, Tag, Pencil, Trash2 } from 'lucide-react';
import { calcTargetProgress, getTargetStatus, formatPrimTRY } from '@/lib/targetUtils';
import DaysRemainingBadge from '@/components/targets/DaysRemainingBadge';

const colorMap = {
  emerald: 'bg-emerald-500',
  blue: 'bg-blue-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  slate: 'bg-slate-400',
};
// İlerleme çubuğu dolgu rengi (durum rengine göre)
const barMap = {
  emerald: '[&>div]:bg-emerald-500',
  blue: '[&>div]:bg-blue-500',
  amber: '[&>div]:bg-amber-500',
  red: '[&>div]:bg-red-500',
  slate: '[&>div]:bg-slate-400',
};
const badgeMap = {
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  amber: 'bg-primary/10 text-primary border border-primary/25',
  red: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
  slate: 'bg-muted text-muted-foreground border border-border dark:bg-slate-500/15 dark:text-slate-300 dark:border-slate-500/30',
};

const fmtDate = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('tr-TR') : '—');

function BranchRow({ target, records, isAdmin, onEdit, onDelete }) {
  const prog = calcTargetProgress(target, records);
  const status = getTargetStatus(prog.overallPct, target.end_date, prog.allComplete);

  return (
    <div className="flex items-center gap-3 px-4 py-2.5 border-t-2 border-slate-400 dark:border-slate-500 hover:bg-muted/30 transition-colors">
      <div className="w-32 shrink-0 min-w-0">
        <p className="text-sm font-semibold text-foreground truncate">{target.branch_name}</p>
        <Badge className={`${badgeMap[status.color]} text-[10px] px-1.5 py-0 mt-0.5 rounded-none`}>{status.label}</Badge>
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        {target.target_count > 0 && (
          <div>
            <div className="flex items-center justify-between text-xs mb-0.5">
              <span className="text-muted-foreground">Adet</span>
              <span className="font-semibold tabular-nums">
                {prog.actualCount} / {target.target_count}
                <span className="text-muted-foreground ml-1">(%{(prog.countPct || 0).toFixed(0)})</span>
              </span>
            </div>
            <Progress value={Math.min(prog.countPct || 0, 100)} className={`h-1.5 ${barMap[status.color]}`} />
          </div>
        )}
        {target.target_premium > 0 && (
          <div>
            <div className="flex items-center justify-between text-xs mb-0.5">
              <span className="text-muted-foreground">Brüt Prim</span>
              <span className="font-semibold tabular-nums">
                {formatPrimTRY(prog.actualPremium)} / {formatPrimTRY(target.target_premium)}
                <span className="text-muted-foreground ml-1">(%{(prog.premiumPct || 0).toFixed(0)})</span>
              </span>
            </div>
            <Progress value={Math.min(prog.premiumPct || 0, 100)} className={`h-1.5 ${barMap[status.color]}`} />
          </div>
        )}
      </div>

      {isAdmin && (
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(target)}>
            <Pencil className="w-3.5 h-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => onDelete(target)}>
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}

export default function TargetGroupCard({ group, records, isAdmin, onEdit, onEditGroup, onDelete }) {
  const { title, company_name, main_category, product_code, start_date, end_date, targets } = group;

  return (
    <Card className="border-2 border-slate-400 dark:border-slate-500 shadow-md bg-muted/40 overflow-hidden">
      <div className="px-4 pt-4 pb-3 border-b-2 border-slate-400 dark:border-slate-500 bg-card/40">
        <div className="flex items-center gap-2 mb-2">
          <Target className="w-4 h-4 text-primary shrink-0" />
          <h3 className="font-bold text-foreground truncate">{title}</h3>
          <DaysRemainingBadge endDate={end_date} className="ml-auto shrink-0" />
          <span className="text-xs text-muted-foreground shrink-0">{targets.length} şube</span>
          {isAdmin && onEditGroup && (
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onEditGroup} title="Hedefi düzenle">
              <Pencil className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {company_name && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
              <Building2 className="w-3 h-3" /> {company_name}
            </span>
          )}
          {main_category && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
              <Tag className="w-3 h-3" /> {main_category}
            </span>
          )}
          {product_code && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
              <Tag className="w-3 h-3" /> Kod: {product_code}
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/60 text-muted-foreground">
            <Calendar className="w-3 h-3" /> {fmtDate(start_date)} – {fmtDate(end_date)}
          </span>
        </div>
      </div>

      <CardContent className="p-0 pb-1">
        {targets.map(t => (
          <BranchRow key={t.id} target={t} records={records} isAdmin={isAdmin} onEdit={onEdit} onDelete={onDelete} />
        ))}
      </CardContent>
    </Card>
  );
}