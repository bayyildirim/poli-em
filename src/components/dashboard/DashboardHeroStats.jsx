import { AlertCircle, CheckCircle, Clock, FileText, Loader2 } from 'lucide-react';

const smallCards = [
  { key: 'total', label: 'Toplam Poliçe', icon: FileText, valueClass: 'text-foreground', iconClass: 'text-primary bg-primary/10' },
  { key: 'completed', label: 'Tamamlanan', icon: CheckCircle, valueClass: 'text-emerald-600', iconClass: 'text-emerald-600 bg-emerald-500/10' },
  { key: 'pending', label: 'Bekleyen', icon: Clock, valueClass: 'text-amber-500', iconClass: 'text-amber-500 bg-amber-500/10' },
  { key: 'failed', label: 'Hatalı', icon: AlertCircle, valueClass: 'text-red-500', iconClass: 'text-red-500 bg-red-500/10' },
];

export default function DashboardHeroStats({ loading, mask, formatPrim, totalPremium, normalCount, duplicateCount, totalCount, completedCount, pendingCount, failedCount }) {
  const values = { total: normalCount, completed: completedCount, pending: pendingCount, failed: failedCount };
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-[1.05fr_1fr]">
      <div className="relative flex min-h-28 items-center overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-primary/5 p-5 shadow-sm md:min-h-80 md:p-10">
        <div className="absolute inset-y-0 left-0 w-1.5 md:w-2 bg-primary" />
        <div className="pl-2 min-w-0"><p className="text-xs font-extrabold uppercase tracking-wide text-foreground md:text-lg">Toplam Prim</p><div className="mt-1 md:mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground tabular-nums break-words md:text-6xl">{loading ? <Loader2 className="h-7 w-7 animate-spin text-primary" /> : mask(formatPrim(totalPremium))}</div></div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 md:gap-4">
        {smallCards.map(({ key, label, icon: Icon, valueClass, iconClass }) => <div key={key} className="rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/5 to-primary/10 p-3.5 shadow-sm md:p-6"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-[11px] font-extrabold uppercase tracking-wide text-foreground md:text-sm">{label}</p><div className={`mt-1 text-xl sm:text-2xl font-extrabold tabular-nums md:text-4xl ${valueClass}`}>{loading ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : mask(values[key].toLocaleString('tr-TR'))}</div>{key === 'total' && !loading && <p className="mt-1 text-[10px] leading-snug text-muted-foreground md:text-xs">Normal: {mask(normalCount.toLocaleString('tr-TR'))} • Mükerrer: {mask(duplicateCount.toLocaleString('tr-TR'))}<br />Toplam: {mask(totalCount.toLocaleString('tr-TR'))}</p>}</div><div className={`flex h-8 w-8 md:h-10 md:w-10 shrink-0 items-center justify-center rounded-xl ${iconClass}`}><Icon className="h-4 w-4 md:h-5 md:w-5" /></div></div></div>)}
      </div>
    </div>
  );
}