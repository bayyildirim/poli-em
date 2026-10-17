import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { FileText, TrendingUp, Loader2 } from 'lucide-react';
import { getRecordDateObj } from '@/lib/utils';

// Sayfanın en üstünde yer alan kart: günün toplam poliçe/prim özeti + branş (ana tür) bazlı dökümü
export default function DailyProductionCard({ records, getPrimTRY, formatPrim, mask, loading, getMainTypeName }) {
  const navigate = useNavigate();

  const stats = useMemo(() => {
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());

    let total = 0;
    let prim = 0;
    const byType = {};

    records.forEach(r => {
      const d = getRecordDateObj(r);
      if (!d) return;
      const str = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (str !== todayStr) return;

      const primVal = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
      total += 1;
      prim += primVal;

      const typeName = getMainTypeName?.(r.policy_type_name) || r.policy_type_name || 'Tanımsız';
      if (!byType[typeName]) byType[typeName] = { name: typeName, count: 0, prim: 0 };
      byType[typeName].count += 1;
      byType[typeName].prim += primVal;
    });

    return { total, prim, types: Object.values(byType).sort((a, b) => b.prim - a.prim) };
  }, [records, getPrimTRY, getMainTypeName]);

  if (loading) {
    return (
      <Card className="border border-border shadow-sm">
        <CardContent className="flex items-center justify-center h-32">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const dailyUrl = `/policies?datePreset=today&startDate=${todayStr}&endDate=${todayStr}&dateField=tanzim`;

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Günlük Üretim</h3>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div
            className="rounded-xl border border-border bg-card p-4 flex items-start justify-between cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate(dailyUrl)}
          >
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Poliçe</p>
              <div className="text-2xl font-extrabold text-foreground mt-1 tabular-nums">
                {mask(stats.total.toLocaleString('tr-TR'))}
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-primary" />
            </div>
          </div>

          <div
            className="rounded-xl border border-border bg-card p-4 flex items-start justify-between cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate(dailyUrl)}
          >
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Prim</p>
              <div className="text-xl font-extrabold text-primary mt-1 tabular-nums">{mask(formatPrim(stats.prim))}</div>
            </div>
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-primary" />
            </div>
          </div>
        </div>

        {stats.types.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Branş Bazlı</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {stats.types.map(t => (
                <div key={t.name} className="rounded-xl border border-border bg-card p-3 space-y-1">
                  <p className="font-semibold text-foreground truncate text-sm">{t.name}</p>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {mask(t.count.toLocaleString('tr-TR'))} adet
                    </span>
                    <span className="tabular-nums font-bold text-primary text-sm">
                      {mask(formatPrim(t.prim))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}