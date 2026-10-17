import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Wallet, FileText, FilePlus2, Calculator } from 'lucide-react';
import { getPrimTRY } from '@/lib/utils';

export default function FinanceKpiCards({ records, formatPrim, mask }) {
  const stats = useMemo(() => {
    const completed = records.filter(r => r.extraction_status === 'completed');
    const police = completed.filter(r => r.document_type !== 'Zeyil');
    const zeyil = completed.filter(r => r.document_type === 'Zeyil');
    const total = completed.reduce((s, r) => s + getPrimTRY(r), 0);

    return {
      total,
      policeCount: police.length,
      policePrim: police.reduce((s, r) => s + getPrimTRY(r), 0),
      zeyilCount: zeyil.length,
      zeyilPrim: zeyil.reduce((s, r) => s + getPrimTRY(r), 0),
      avgPrim: completed.length ? total / completed.length : 0,
      completedCount: completed.length,
      allCount: records.length,
    };
  }, [records]);

  const cards = [
    { label: 'Toplam Brüt Prim', value: formatPrim(stats.total), hint: `${stats.allCount.toLocaleString('tr-TR')} kayıt`, icon: Wallet, valueClass: 'text-primary' },
    { label: 'Poliçe Primi', value: formatPrim(stats.policePrim), hint: `${stats.policeCount.toLocaleString('tr-TR')} poliçe`, icon: FileText, valueClass: 'text-primary' },
    { label: 'Zeyil Net Etkisi', value: formatPrim(stats.zeyilPrim), hint: `${stats.zeyilCount.toLocaleString('tr-TR')} zeyil`, icon: FilePlus2, valueClass: stats.zeyilPrim < 0 ? 'text-destructive' : 'text-primary' },
    { label: 'Ortalama Prim', value: formatPrim(stats.avgPrim), hint: `${stats.completedCount.toLocaleString('tr-TR')} işlenmiş kayıt`, icon: Calculator, valueClass: 'text-primary' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
      {cards.map(({ label, value, hint, icon: Icon, valueClass }) => (
        <Card key={label} className="border border-border shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</p>
                <div className={`text-lg sm:text-xl font-extrabold mt-1 tabular-nums ${valueClass}`}>{mask(value)}</div>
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