const ROWS = [
  { key: 'police', label: 'Poliçe', color: 'text-foreground' },
  { key: 'zeyil', label: 'Zeyil', color: 'text-sky-600' },
  { key: 'iptal', label: 'İptal', color: 'text-red-600' },
];

export default function BranchTypeCard({ type, mask, formatPrim }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
      <p className="font-semibold text-foreground truncate text-sm">{type.name}</p>
      <div className="space-y-1">
        {ROWS.map(row => (
          <div key={row.key} className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-muted-foreground shrink-0">{row.label}</span>
            <span className="flex items-baseline gap-2 tabular-nums">
              <span className={`font-semibold ${row.color}`}>
                {mask(type[row.key].count.toLocaleString('tr-TR'))} adet
              </span>
              <span className={`font-bold ${row.color} whitespace-nowrap`}>
                {mask(formatPrim(type[row.key].prim))}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}