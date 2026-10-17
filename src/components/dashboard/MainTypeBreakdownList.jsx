import { Card, CardContent } from '@/components/ui/card';

// Branş (ana tür) bazlı adet + prim dağılımı — günlük üretimin detayı
export default function MainTypeBreakdownList({ items, formatPrim, mask }) {
  if (!items || items.length === 0) return null;

  return (
    <Card className="border-0 shadow-sm mt-2.5">
      <CardContent className="p-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Branş Bazlı</p>
        <div className="space-y-1.5">
          {items.map((item) => (
            <div key={item.name} className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-foreground truncate">{item.name}</span>
              <span className="ml-auto tabular-nums text-muted-foreground shrink-0">
                {mask(item.count.toLocaleString('tr-TR'))} adet
              </span>
              <span className="tabular-nums font-bold text-primary text-right w-24 shrink-0">
                {mask(formatPrim(item.prim))}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}