import { Loader2 } from 'lucide-react';

export default function DashboardHeroStats({ loading, mask, formatPrim, totalPremium, normalCount, duplicateCount, totalCount, completedCount, pendingCount, failedCount }) {
  const items = [
    {
      label: 'Toplam Poliçe',
      value: mask(normalCount.toLocaleString('tr-TR')),
      sub: `Mükerrer: ${mask(duplicateCount.toLocaleString('tr-TR'))} · Top: ${mask(totalCount.toLocaleString('tr-TR'))}`,
    },
    {
      label: 'Tamamlanan',
      value: mask(completedCount.toLocaleString('tr-TR')),
      color: '#1f8f55',
    },
    {
      label: 'Bekleyen',
      value: mask(pendingCount.toLocaleString('tr-TR')),
      color: '#F2A65A',
    },
    {
      label: 'Hatalı',
      value: mask(failedCount.toLocaleString('tr-TR')),
      color: '#e4503c',
    },
    {
      label: 'Toplam Prim',
      value: mask(formatPrim(totalPremium)),
    },
  ];

  return (
    <div className="sv-kpi-strip sv-a sv-d1">
      {items.map((item) => (
        <div key={item.label} className="sv-kpi-cell">
          <div className="sv-lbl">{item.label}</div>
          <div className="sv-num" style={item.color ? { color: item.color } : undefined}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" style={{ color: '#FF7A59' }} /> : item.value}
          </div>
          {!loading && item.sub && <div className="sv-kpi-sub">{item.sub}</div>}
        </div>
      ))}
    </div>
  );
}