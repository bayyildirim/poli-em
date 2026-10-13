import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, CalendarDays, Calendar } from 'lucide-react';

const MONTHS_FULL = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

import { getRecordDateObj } from '@/lib/utils';

export default function BranchDailyMonthlyTracker({ branches, records, getPrimTRY, formatPrim, mask, loading }) {
  const today = new Date();
  const [selectedMonth, setSelectedMonth] = useState(String(today.getMonth()));
  const [selectedYear, setSelectedYear] = useState(String(today.getFullYear()));

  const getRecordDate = getRecordDateObj;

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
    const completed = records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      // İptal/Satış poliçeleri hariç tut
      const zeyilAdi = String(r.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      if (zeyilAdi.includes('iptal') || zeyilAdi.includes('satış') || zeyilAdi.includes('satis')) return false;
      return true;
    });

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
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr>
                <th className="text-left py-2 px-2 md:py-3 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider bg-card" rowSpan={2}>Şube</th>
                <th className="text-center py-2 px-2 md:py-2.5 md:px-3 text-[10px] md:text-xs font-bold text-blue-700 uppercase tracking-wider bg-muted/40 border-b border-blue-200 rounded-tl-lg" colSpan={2}>
                  <div className="flex items-center justify-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5 md:w-4 md:h-4" />
                    <span className="text-xs md:text-sm">BUGÜN</span>
                  </div>
                </th>
                <th className="text-center py-2 px-2 md:py-2.5 md:px-3 text-[10px] md:text-xs font-bold text-violet-700 uppercase tracking-wider bg-violet-50 border-b border-violet-200 border-l-2 border-l-violet-200 rounded-tr-lg" colSpan={2}>
                  <div className="flex items-center justify-center gap-1">
                    <Calendar className="w-3.5 h-3.5 md:w-4 md:h-4" />
                    <span className="text-xs md:text-sm">{MONTHS_FULL[Number(selectedMonth)].toLocaleUpperCase('tr-TR')} {selectedYear}</span>
                  </div>
                </th>
              </tr>
              <tr className="border-b-2 border-border">
                <th className="text-right py-1.5 px-1.5 md:py-2 md:px-3 text-[10px] md:text-xs font-semibold text-blue-500 bg-muted/40">Adet</th>
                <th className="text-right py-1.5 px-2 md:py-2 md:px-3 text-[10px] md:text-xs font-semibold text-blue-500 bg-muted/40">Prim</th>
                <th className="text-right py-1.5 px-1.5 md:py-2 md:px-3 text-[10px] md:text-xs font-semibold text-violet-500 bg-violet-50/60 border-l-2 border-l-violet-200">Adet</th>
                <th className="text-right py-1.5 px-2 md:py-2 md:px-3 text-[10px] md:text-xs font-semibold text-violet-500 bg-violet-50/60">Prim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr><td colSpan={5} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
              ) : branchData.map(b => (
                <tr key={b.id} className="hover:bg-muted/30 transition-colors">
                  <td className="py-2 px-2 md:py-3 md:px-5 font-bold text-xs md:text-base truncate max-w-[90px] md:max-w-none">{b.name}</td>
                   <td className="py-2 px-1.5 md:py-3 md:px-3 text-right tabular-nums font-bold text-xs md:text-base text-blue-600 bg-muted/40">{mask(b.dailyCount.toLocaleString('tr-TR'))}</td>
                   <td className="py-2 px-2 md:py-3 md:px-3 text-right tabular-nums font-bold text-xs md:text-base text-blue-600 bg-muted/40 whitespace-nowrap">{mask(formatPrim(b.dailyPrim))}</td>
                   <td className="py-2 px-1.5 md:py-3 md:px-3 text-right tabular-nums font-bold text-xs md:text-base text-violet-600 bg-violet-50/30 border-l-2 border-l-violet-100">{mask(b.monthlyCount.toLocaleString('tr-TR'))}</td>
                   <td className="py-2 px-2 md:py-3 md:px-3 text-right tabular-nums font-bold text-xs md:text-base text-violet-600 bg-violet-50/30 whitespace-nowrap">{mask(formatPrim(b.monthlyPrim))}</td>
                </tr>
              ))}
            </tbody>
            {branchData.length > 1 && (
            <tfoot>
              <tr className="border-t-2 border-border">
                <td className="py-2.5 px-2 md:py-3.5 md:px-5 font-extrabold text-xs md:text-base bg-muted/30">Toplam</td>
                <td className="py-2.5 px-1.5 md:py-3.5 md:px-3 text-right font-extrabold text-xs md:text-base tabular-nums text-blue-700 bg-blue-100/50">{mask(totals.dailyCount.toLocaleString('tr-TR'))}</td>
                <td className="py-2.5 px-2 md:py-3.5 md:px-3 text-right font-extrabold text-xs md:text-base tabular-nums text-blue-700 bg-blue-100/50 whitespace-nowrap">{mask(formatPrim(totals.dailyPrim))}</td>
                <td className="py-2.5 px-1.5 md:py-3.5 md:px-3 text-right font-extrabold text-xs md:text-base tabular-nums text-violet-700 bg-violet-100/50 border-l-2 border-l-violet-200">{mask(totals.monthlyCount.toLocaleString('tr-TR'))}</td>
                <td className="py-2.5 px-2 md:py-3.5 md:px-3 text-right font-extrabold text-xs md:text-base tabular-nums text-violet-700 bg-violet-100/50 whitespace-nowrap">{mask(formatPrim(totals.monthlyPrim))}</td>
              </tr>
            </tfoot>
            )}
          </table>
        </div>
      </CardContent>
    </Card>
  );
}