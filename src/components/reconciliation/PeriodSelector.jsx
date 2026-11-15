import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CalendarDays } from 'lucide-react';
import { MONTHS, periodLabel } from '@/lib/reconciliationUtils';

export default function PeriodSelector({ period, onChange, years, selectedPeriods = [] }) {
  const [year, month] = String(period).split('-');
  const setPeriod = (nextYear, nextMonth) => onChange(`${nextYear}-${String(Number(nextMonth)).padStart(2, '0')}`);
  const selectionText = selectedPeriods.length > 1
    ? `${selectedPeriods.map(periodLabel).join(' + ')} (${selectedPeriods.length} dönem)`
    : periodLabel(period);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Komisyon Mutabakatı</h1>
        <p className="text-sm text-muted-foreground">
          Aylık komisyon belgeleri, program komisyonu ve banka hareketlerini karşılaştırır
        </p>
        <p className="text-xs text-muted-foreground mt-1">Seçili dönem: {selectionText}</p>
      </div>

      <div className="flex items-center gap-2">
        <CalendarDays className="w-4 h-4 text-muted-foreground" />
        <Select value={month} onValueChange={(nextMonth) => setPeriod(year, nextMonth)}>
          <SelectTrigger className="w-[130px]"><SelectValue placeholder="Ay" /></SelectTrigger>
          <SelectContent>
            {MONTHS.map((label, index) => (
              <SelectItem key={label} value={String(index + 1).padStart(2, '0')}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={year} onValueChange={(nextYear) => setPeriod(nextYear, month)}>
          <SelectTrigger className="w-[110px]"><SelectValue placeholder="Yıl" /></SelectTrigger>
          <SelectContent>
            {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}