import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, CalendarDays, Calendar } from 'lucide-react';

const MONTHS_FULL = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export default function BranchDailyMonthlyTracker({ branches, records, getPrimTRY, formatPrim, mask, loading }) {
  const today = new Date();
  const [selectedMonth, setSelectedMonth] = useState(String(today.getMonth()));
  const [selectedYear, setSelectedYear] = useState(String(today.getFullYear()));

  const getRecordDate = (r) => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  };

  const availableYears = useMemo(() => {
    const years = new Set();
    records.forEach(r => {
      const d = getRecordDate(r);
      if (d) years.add(d.getFullYear());
    });
    if (years.size === 0) years.add(today.getFullYear());
    return Array.from(years).sort((a, b) => b - a);
  }, [records]);

  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const branchData = useMemo(() => {
    const completed = records.filter(r => r.extraction_status === 'completed');

    return branches.map(b => {
      const branchCompleted = completed.filter(r => r.branch_id === b.id);

      // Günlük (bugün)
      const dailyRecords = branchCompleted.filter(r => {
        const d = getRecordDate(r);
        if (!d) return false;
        const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return dStr === todayStr;
      });

      // Aylık (seçili ay/yıl)
      const monthlyRecords = branchCompleted.filter(r => {
        const d = getRecordDate(r);
        if (!d) return false;
        return d.getFullYear() === Number(selectedYear) && d.getMonth() === Number(selectedMonth);
      });

      return {
        id: b.id,
        name: b.name,
        dailyCount: dailyRecords.length,
        dailyPrim: dailyRecords.reduce((s, r) => s + getPrimTRY(r), 0),
        monthlyCount: monthlyRecords.length,
        monthlyPrim: monthlyRecords.reduce((s, r) => s + getPrimTRY(r), 0),
      };
    }).sort((a, b) => b.monthlyPrim - a.monthlyPrim);
  }, [branches, records, selectedMonth, selectedYear, todayStr]);

  const totals = useMemo(() => {
    return branchData.reduce((acc, b) => ({
      dailyCount: acc.dailyCount + b.dailyCount,
      dailyPrim: acc.dailyPrim + b.dailyPrim,
      monthlyCount: acc.monthlyCount + b.monthlyCount,
      monthlyPrim: acc.monthlyPrim + b.monthlyPrim,
    }), { dailyCount: 0, dailyPrim: 0, monthlyCount: 0, monthlyPrim: 0 });
  }, [branchData]);

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <CardTitle className="text-lg font-bold tracking-tight flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-primary" />
            Günlük & Aylık Şube Takibi
          </CardTitle>
          <div className="flex gap-2">
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableYears.map(y => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS_FULL.map((m, i) => (
                  <SelectItem key={i} value={String(i)}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th className="text-left py-3 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider" rowSpan={2}>Şube</th>
                <th className="text-center py-2 px-3 text-xs font-bold text-blue-600 uppercase tracking-wider border-b border-border" colSpan={2}>
                  <div className="flex items-center justify-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5" />
                    Bugün
                  </div>
                </th>
                <th className="text-center py-2 px-3 text-xs font-bold text-violet-600 uppercase tracking-wider border-b border-border" colSpan={2}>
                  <div className="flex items-center justify-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {MONTHS_FULL[Number(selectedMonth)]} {selectedYear}
                  </div>
                </th>
              </tr>
              <tr className="border-b border-border">
                <th className="text-right py-2 px-3 text-xs font-semibold text-muted-foreground">Adet</th>
                <th className="text-right py-2 px-3 text-xs font-semibold text-muted-foreground">Prim</th>
                <th className="text-right py-2 px-3 text-xs font-semibold text-muted-foreground">Adet</th>
                <th className="text-right py-2 px-3 text-xs font-semibold text-muted-foreground">Prim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr><td colSpan={5} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
              ) : branchData.map(b => (
                <tr key={b.id} className="hover:bg-muted/30 transition-colors">
                  <td className="py-3 px-5 font-semibold">{b.name}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-bold text-blue-600">{mask(b.dailyCount.toLocaleString('tr-TR'))}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-semibold text-blue-600">{mask(formatPrim(b.dailyPrim))}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-bold text-violet-600">{mask(b.monthlyCount.toLocaleString('tr-TR'))}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-semibold text-violet-600">{mask(formatPrim(b.monthlyPrim))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/30">
                <td className="py-3.5 px-5 font-extrabold text-sm">Toplam</td>
                <td className="py-3.5 px-3 text-right font-extrabold tabular-nums text-blue-600">{mask(totals.dailyCount.toLocaleString('tr-TR'))}</td>
                <td className="py-3.5 px-3 text-right font-extrabold tabular-nums text-blue-600">{mask(formatPrim(totals.dailyPrim))}</td>
                <td className="py-3.5 px-3 text-right font-extrabold tabular-nums text-violet-600">{mask(totals.monthlyCount.toLocaleString('tr-TR'))}</td>
                <td className="py-3.5 px-3 text-right font-extrabold tabular-nums text-violet-600">{mask(formatPrim(totals.monthlyPrim))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}