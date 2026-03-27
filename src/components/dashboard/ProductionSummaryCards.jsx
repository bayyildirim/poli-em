import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { FileText, TrendingUp, CheckCircle, Clock, AlertCircle, Loader2 } from 'lucide-react';

export default function ProductionSummaryCards({ records, getPrimTRY, formatPrim, mask, loading }) {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const currentMonth = today.getMonth();
  const currentYear = today.getFullYear();

  const getRecordDate = (r) => {
    const data = r.extracted_data || {};
    const dateStr = data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  };

  const stats = useMemo(() => {
    const daily = { total: 0, prim: 0, completed: 0, pending: 0, failed: 0 };
    const monthly = { total: 0, prim: 0, completed: 0, pending: 0, failed: 0 };
    const yearly = { total: 0, prim: 0, completed: 0, pending: 0, failed: 0 };

    records.forEach(r => {
      const d = getRecordDate(r);
      if (!d) return;

      const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const isToday = dStr === todayStr;
      const isMonth = d.getFullYear() === currentYear && d.getMonth() === currentMonth;
      const isYear = d.getFullYear() === currentYear;
      const isCompleted = r.extraction_status === 'completed';
      const isPending = r.extraction_status === 'pending' || r.extraction_status === 'processing';
      const isFailed = r.extraction_status === 'failed';
      const prim = isCompleted ? getPrimTRY(r) : 0;

      if (isToday) {
        daily.total++;
        daily.prim += prim;
        if (isCompleted) daily.completed++;
        if (isPending) daily.pending++;
        if (isFailed) daily.failed++;
      }
      if (isMonth) {
        monthly.total++;
        monthly.prim += prim;
        if (isCompleted) monthly.completed++;
        if (isPending) monthly.pending++;
        if (isFailed) monthly.failed++;
      }
      if (isYear) {
        yearly.total++;
        yearly.prim += prim;
        if (isCompleted) yearly.completed++;
        if (isPending) yearly.pending++;
        if (isFailed) yearly.failed++;
      }
    });

    return { daily, monthly, yearly };
  }, [records, todayStr, currentMonth, currentYear]);

  const periods = [
    { label: 'Günlük Üretim', data: stats.daily },
    { label: 'Aylık Üretim', data: stats.monthly },
    { label: 'Yıllık Üretim', data: stats.yearly },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-24">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {periods.map(({ label, data }) => (
        <div key={label}>
          <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider mb-2">{label}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <Card className="border-0 shadow-sm overflow-hidden">
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-blue-600" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Toplam Poliçe</p>
                    <div className="text-2xl font-extrabold text-foreground mt-1 tabular-nums">{mask(data.total.toLocaleString('tr-TR'))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center">
                    <FileText className="w-4 h-4 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm overflow-hidden">
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-indigo-500" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Toplam Prim</p>
                    <div className="text-lg font-extrabold text-primary mt-1 tabular-nums">{mask(formatPrim(data.prim))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
                    <TrendingUp className="w-4 h-4 text-primary" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm overflow-hidden">
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-green-500" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Tamamlanan</p>
                    <div className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">{mask(data.completed.toLocaleString('tr-TR'))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center">
                    <CheckCircle className="w-4 h-4 text-emerald-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm overflow-hidden">
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-400 to-orange-500" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Bekleyen</p>
                    <div className="text-2xl font-extrabold text-amber-500 mt-1 tabular-nums">{mask(data.pending.toLocaleString('tr-TR'))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center">
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm overflow-hidden">
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-rose-400 to-red-500" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Hatalı</p>
                    <div className="text-2xl font-extrabold text-red-500 mt-1 tabular-nums">{mask(data.failed.toLocaleString('tr-TR'))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center">
                    <AlertCircle className="w-4 h-4 text-red-500" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ))}
    </div>
  );
}