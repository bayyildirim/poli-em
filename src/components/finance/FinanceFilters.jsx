import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export default function FinanceFilters({
  selectedBranch, onBranchChange, branches,
  filterYear, onYearChange, filterMonth, onMonthChange, availableYears,
  hideNumbers, onToggleNumbers, onReset,
}) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Finans</h1>
        <p className="text-sm text-muted-foreground">Prim, şirket ve branş bazlı finansal özet</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={selectedBranch} onValueChange={onBranchChange}>
          <SelectTrigger className="w-[150px]"><SelectValue placeholder="Şube" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Şubeler</SelectItem>
            {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterYear} onValueChange={onYearChange}>
          <SelectTrigger className="w-[120px]"><SelectValue placeholder="Yıl" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Yıllar</SelectItem>
            {availableYears.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterMonth} onValueChange={onMonthChange}>
          <SelectTrigger className="w-[120px]"><SelectValue placeholder="Ay" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Aylar</SelectItem>
            {MONTHS.map((m, i) => <SelectItem key={m} value={String(i)}>{m}</SelectItem>)}
          </SelectContent>
        </Select>

        <Button variant="outline" size="sm" onClick={onToggleNumbers} className="gap-1.5">
          {hideNumbers ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          <span className="hidden sm:inline">{hideNumbers ? 'Sayıları göster' : 'Sayıları gizle'}</span>
        </Button>

        <Button variant="ghost" size="sm" onClick={onReset} className="gap-1.5 text-muted-foreground">
          <RotateCcw className="w-4 h-4" /> Sıfırla
        </Button>
      </div>
    </div>
  );
}