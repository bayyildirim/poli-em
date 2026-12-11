import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function DashboardHeroControls({ hideNumbers, onToggleNumbers, branchLocked, selectedBranch, onBranchChange, branches, filterYear, onYearChange, availableYears, filterMonth, onMonthChange, months, onReset }) {
  const hasFilters = filterYear !== 'all' || filterMonth !== 'all' || (!branchLocked && selectedBranch !== 'all');
  return (
    <div className="sv-top sv-a">
      <div>
        <h1>Dashboard</h1>
        <div className="sv-sub">Şube üretim özeti ve performans analizi</div>
      </div>
      <div className="sv-fl">
        <Button type="button" variant="ghost" className="sv-pill" onClick={onToggleNumbers}>
          {hideNumbers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          <span>{hideNumbers ? 'Sayıları göster' : 'Sayıları gizle'}</span>
        </Button>
        {!branchLocked && (
          <Select value={selectedBranch} onValueChange={onBranchChange}>
            <SelectTrigger className="sv-pill sv-sel">
              <SelectValue placeholder="Şube seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şubeler</SelectItem>
              {branches.map(branch => (
                <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={filterYear} onValueChange={onYearChange}>
          <SelectTrigger className="sv-pill sv-sel">
            <SelectValue placeholder="Yıl" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Yıllar</SelectItem>
            {availableYears.map(year => (
              <SelectItem key={year} value={String(year)}>{year}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterMonth} onValueChange={onMonthChange}>
          <SelectTrigger className="sv-pill sv-sel">
            <SelectValue placeholder="Ay" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Aylar</SelectItem>
            {months.map((month, index) => (
              <SelectItem key={month} value={String(index)}>{month}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="ghost" className="sv-pill sv-c" onClick={onReset} disabled={!hasFilters}>
          Sıfırla
        </Button>
      </div>
    </div>
  );
}