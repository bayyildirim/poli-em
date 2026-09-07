import { Eye, EyeOff, Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function DashboardHeroControls({ hideNumbers, onToggleNumbers, branchLocked, selectedBranch, onBranchChange, branches, filterYear, onYearChange, availableYears, filterMonth, onMonthChange, months, onReset }) {
  const hasFilters = filterYear !== 'all' || filterMonth !== 'all' || (!branchLocked && selectedBranch !== 'all');
  return <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
    <div className="min-w-0"><h1 className="text-3xl font-extrabold tracking-tight text-foreground md:text-4xl">Dashboard</h1><p className="mt-1 whitespace-nowrap text-sm text-muted-foreground">Şube üretim özeti ve performans analizi</p></div>
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" className="h-10 gap-2 rounded-xl px-3 text-xs font-medium" onClick={onToggleNumbers}>{hideNumbers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{hideNumbers ? 'Sayıları göster' : 'Sayıları gizle'}</Button>
      {!branchLocked && <Select value={selectedBranch} onValueChange={onBranchChange}><SelectTrigger className="h-10 w-36 rounded-xl font-medium"><SelectValue placeholder="Şube seç" /></SelectTrigger><SelectContent><SelectItem value="all">Tüm Şubeler</SelectItem>{branches.map(branch => <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>)}</SelectContent></Select>}
      <Select value={filterYear} onValueChange={onYearChange}><SelectTrigger className="h-10 w-24 rounded-xl font-medium"><SelectValue placeholder="Yıl" /></SelectTrigger><SelectContent><SelectItem value="all">Tüm Yıllar</SelectItem>{availableYears.map(year => <SelectItem key={year} value={String(year)}>{year}</SelectItem>)}</SelectContent></Select>
      <Select value={filterMonth} onValueChange={onMonthChange}><SelectTrigger className="h-10 w-28 rounded-xl font-medium"><SelectValue placeholder="Ay" /></SelectTrigger><SelectContent><SelectItem value="all">Tüm Aylar</SelectItem>{months.map((month, index) => <SelectItem key={month} value={String(index)}>{month}</SelectItem>)}</SelectContent></Select>
      <Button variant="ghost" className="h-10 px-2 text-sm text-primary hover:bg-primary/10 hover:text-primary disabled:opacity-40" onClick={onReset} disabled={!hasFilters}>Sıfırla</Button>
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground shadow-sm" aria-hidden="true"><Filter className="h-4 w-4" /></div>
    </div>
  </div>;
}