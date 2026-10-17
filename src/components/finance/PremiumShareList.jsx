import { Card, CardContent } from '@/components/ui/card';

export default function PremiumShareList({ title, items, formatPrim, mask, emptyText = 'Bu dönem için kayıt yok.' }) {
  const total = items.reduce((s, i) => s + Math.abs(i.prim), 0);

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">{title}</h3>

        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">{emptyText}</p>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {items.map(item => {
              const share = total > 0 ? (Math.abs(item.prim) / total) * 100 : 0;
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-semibold text-foreground truncate">{item.name}</span>
                    <span className="tabular-nums font-bold text-primary shrink-0">{mask(formatPrim(item.prim))}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                      <div className="h-full theme-accent-bar rounded-full" style={{ width: `${share}%` }} />
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0 w-28 text-right">
                      {mask(item.count.toLocaleString('tr-TR'))} adet · %{share.toFixed(1)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}