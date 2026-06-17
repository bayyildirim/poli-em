import { Card, CardContent } from '@/components/ui/card';
import { FileText, TrendingUp, XCircle } from 'lucide-react';

const formatCurrency = (val) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(val || 0);

const slugify = (name) => 'bransard-' + String(name).replace(/\s+/g, '-').toLocaleLowerCase('tr-TR');

export default function MonthlySummaryCards({ data }) {
  const handleScrollTo = (name) => {
    const el = document.getElementById(slugify(name));
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-primary');
    setTimeout(() => el.classList.remove('ring-2', 'ring-primary'), 1500);
  };

  const totalPolicies = data.reduce((sum, c) => sum + (c.totalPolicyCount || 0), 0);
  const totalCancels = data.reduce((sum, c) => sum + (c.totalCancelCount || 0), 0);
  const totalPremium = data.reduce((sum, c) => sum + (c.totalPremium || 0), 0);

  const branchCounts = [...data]
    .map((c) => ({ name: c.mainCategory, count: c.totalPolicyCount || 0 }))
    .sort((a, b) => b.count - a.count);

  const cards = [
    { label: 'Toplam Poliçe', value: totalPolicies.toLocaleString('tr-TR'), icon: FileText, color: 'text-blue-600', bg: 'bg-muted/40', bar: 'from-blue-500 to-blue-600' },
    { label: 'Toplam İptal', value: totalCancels.toLocaleString('tr-TR'), icon: XCircle, color: 'text-red-600', bg: 'bg-muted/40', bar: 'from-red-500 to-red-600' },
    { label: 'Net Prim', value: formatCurrency(totalPremium), icon: TrendingUp, color: 'text-primary', bg: 'bg-primary/10', bar: 'from-primary to-indigo-500' },
  ];

  return (
    <div className="space-y-3 md:space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
        {cards.map((card) => (
          <Card key={card.label} className="border-0 shadow-sm overflow-hidden">
            <CardContent className="p-4 relative">
              <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${card.bar}`} />
              <div className="flex items-start justify-between pt-1">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{card.label}</p>
                  <div className={`text-lg md:text-2xl font-extrabold mt-1 tabular-nums truncate ${card.color}`}>{card.value}</div>
                </div>
                <div className={`w-9 h-9 md:w-11 md:h-11 rounded-xl ${card.bg} flex items-center justify-center shrink-0`}>
                  <card.icon className={`w-4 h-4 md:w-5 md:h-5 ${card.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-0 shadow-sm overflow-hidden">
        <CardContent className="p-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Branş Bazında Adet</p>
          <div className="flex flex-wrap gap-2">
            {branchCounts.map((b) => (
              <button
                key={b.name}
                type="button"
                onClick={() => handleScrollTo(b.name)}
                className="flex items-center gap-2 bg-muted/50 hover:bg-muted rounded-lg px-3 py-1.5 transition-colors cursor-pointer"
              >
                <span className="text-sm font-medium">{b.name}</span>
                <span className="text-sm font-bold tabular-nums text-primary">{b.count.toLocaleString('tr-TR')}</span>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}