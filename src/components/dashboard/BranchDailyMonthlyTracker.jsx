import { useMemo, useState } from 'react';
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
    <div className="sv-card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CalendarDays className="w-5 h-5" style={{ color: '#FF7A59' }} />
          Günlük &amp; Aylık Şube Takibi
        </h3>
        <div className="sv-sel" style={{ marginTop: 0 }}>
          <Select value={selectedYear} onValueChange={setSelectedYear}>
            <SelectTrigger className="sv-pill sv-sel">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map(y => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="sv-pill sv-sel">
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
      <div>
        <div className="overflow-x-auto">
          <table className="sv-tbl w-full text-sm border-collapse table-fixed">
            <colgroup>
              <col className="w-[28%] md:w-[28%]" />
              <col className="w-[14%] md:w-[16%]" />
              <col className="w-[22%] md:w-[20%]" />
              <col className="w-[14%] md:w-[16%]" />
              <col className="w-[22%] md:w-[20%]" />
            </colgroup>
            <thead>
              <tr>
                <th className="text-left !py-2 !px-2 md:!py-3 md:!px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider !rounded-l-[14px]" rowSpan={2}>Şube</th>
                <th className="text-center !py-2 !px-2 md:!py-2.5 md:!px-4 text-[10px] md:text-xs font-bold text-blue-700 uppercase tracking-wider !rounded-none" colSpan={2}>
                  <div className="flex items-center justify-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5 md:w-4 md:h-4" />
                    <span className="text-xs md:text-sm">BUGÜN</span>
                  </div>
                </th>
                <th className="text-center !py-2 !px-2 md:!py-2.5 md:!px-4 text-[10px] md:text-xs font-bold text-violet-700 uppercase tracking-wider !rounded-tl-none !rounded-bl-none !rounded-br-none !rounded-tr-[14px]" colSpan={2}>
                  <div className="flex items-center justify-center gap-1">
                    <Calendar className="w-3.5 h-3.5 md:w-4 md:h-4" />
                    <span className="text-xs md:text-sm">{MONTHS_FULL[Number(selectedMonth)].toLocaleUpperCase('tr-TR')} {selectedYear}</span>
                  </div>
                </th>
              </tr>
              <tr>
                <th className="text-right !py-1.5 !px-2 md:!py-2 md:!px-4 text-[10px] md:text-xs font-semibold text-blue-600 !rounded-none">Adet</th>
                <th className="text-right !py-1.5 !px-2 md:!py-2 md:!px-4 text-[10px] md:text-xs font-semibold text-blue-600 !rounded-none">Prim</th>
                <th className="text-right !py-1.5 !px-2 md:!py-2 md:!px-4 text-[10px] md:text-xs font-semibold text-violet-600 !rounded-none">Adet</th>
                <th className="text-right !py-1.5 !px-2 md:!py-2 md:!px-4 text-[10px] md:text-xs font-semibold text-violet-600 !rounded-tl-none !rounded-tr-none !rounded-bl-none !rounded-br-[14px]">Prim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr><td colSpan={5} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
              ) : branchData.map(b => (
                <tr key={b.id} className="hover:bg-muted/30 transition-colors">
                  <td className="!py-2 !px-2 md:!py-3 md:!px-5 font-bold text-xs md:text-base truncate">{b.name}</td>
                  <td className="!py-2 !px-2 md:!py-3 md:!px-4 text-right tabular-nums font-bold text-xs md:text-base text-blue-600 bg-muted/40">{mask(b.dailyCount.toLocaleString('tr-TR'))}</td>
                  <td className="!py-2 !px-2 md:!py-3 md:!px-4 text-right tabular-nums font-bold text-xs md:text-base text-blue-600 bg-muted/40 whitespace-nowrap">{mask(formatPrim(b.dailyPrim))}</td>
                  <td className="!py-2 !px-2 md:!py-3 md:!px-4 text-right tabular-nums font-bold text-xs md:text-base text-violet-600 bg-violet-50/30">{mask(b.monthlyCount.toLocaleString('tr-TR'))}</td>
                  <td className="!py-2 !px-2 md:!py-3 md:!px-4 text-right tabular-nums font-bold text-xs md:text-base text-violet-600 bg-violet-50/30 whitespace-nowrap">{mask(formatPrim(b.monthlyPrim))}</td>
                </tr>
              ))}
            </tbody>
            {branchData.length > 1 && (
            <tfoot>
              <tr className="border-t-2 border-border">
                <td className="!py-2.5 !px-2 md:!py-3.5 md:!px-5 font-extrabold text-xs md:text-base bg-muted/30">Toplam</td>
                <td className="!py-2.5 !px-2 md:!py-3.5 md:!px-4 text-right font-extrabold text-xs md:text-base tabular-nums text-blue-700 bg-blue-100/50">{mask(totals.dailyCount.toLocaleString('tr-TR'))}</td>
                <td className="!py-2.5 !px-2 md:!py-3.5 md:!px-4 text-right font-extrabold text-xs md:text-base tabular-nums text-blue-700 bg-blue-100/50 whitespace-nowrap">{mask(formatPrim(totals.dailyPrim))}</td>
                <td className="!py-2.5 !px-2 md:!py-3.5 md:!px-4 text-right font-extrabold text-xs md:text-base tabular-nums text-violet-700 bg-violet-100/50">{mask(totals.monthlyCount.toLocaleString('tr-TR'))}</td>
                <td className="!py-2.5 !px-2 md:!py-3.5 md:!px-4 text-right font-extrabold text-xs md:text-base tabular-nums text-violet-700 bg-violet-100/50 whitespace-nowrap">{mask(formatPrim(totals.monthlyPrim))}</td>
              </tr>
            </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}