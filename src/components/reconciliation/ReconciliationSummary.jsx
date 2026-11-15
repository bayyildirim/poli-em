import { Card, CardContent } from '@/components/ui/card';
import { FileSpreadsheet, Coins, Landmark, Scale } from 'lucide-react';

export default function ReconciliationSummary({ totals, formatTL, onSelectType }) {
  const extra = totals.extra || 0;
  const totalBelgeAll = totals.belge + extra;
  const difference = totals.banka - totalBelgeAll;

  const cards = [
    {
      type: 'belge',
      label: 'Belge Komisyonu',
      value: formatTL(totals.belge),
      hint: extra > 0 ? `${totals.belgeCount} satır • +${formatTL(extra)} ek komisyon` : `${totals.belgeCount} satır`,
      icon: FileSpreadsheet,
      valueClass: 'text-primary',
    },
    { type: 'program', label: 'Program Komisyonu', value: formatTL(totals.program), hint: `${totals.programCount} satır`, icon: Coins, valueClass: 'text-primary' },
    { type: 'banka', label: 'Banka Tahsilatı', value: formatTL(totals.banka), hint: `${totals.bankaCount} gelen hareket`, icon: Landmark, valueClass: 'text-primary' },
    {
      type: 'diff_banka',
      label: extra > 0 ? 'Fark (Banka − Belge+Ek)' : 'Fark (Banka − Belge)',
      value: formatTL(difference),
      hint: extra > 0 ? `Toplam belge: ${formatTL(totalBelgeAll)}` : 'Tahsilat farkı',
      icon: Scale,
      valueClass: difference < -1 ? 'text-destructive' : 'text-emerald-600',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
      {cards.map(({ type, label, value, hint, icon: Icon, valueClass }) => (
        <Card
          key={label}
          onClick={() => onSelectType && onSelectType(type)}
          className="border border-border shadow-sm cursor-pointer hover:ring-2 hover:ring-primary/30 transition-all"
        >
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</p>
                <div className={`text-lg sm:text-xl font-extrabold mt-1 tabular-nums ${valueClass}`}>{value}</div>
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
  );
}