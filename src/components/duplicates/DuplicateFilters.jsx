import { Search, RotateCcw } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

function Chip({ active, onClick, label, count }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/50'
      }`}
    >
      {label}
      <span className={`tabular-nums font-semibold ${active ? '' : 'text-primary'}`}>{count}</span>
    </button>
  );
}

export default function DuplicateFilters({ pending, branch, setBranch, company, setCompany, search, setSearch }) {
  const branchCounts = {};
  const companyNames = new Set();
  pending.forEach(r => {
    const b = r.branch_name || 'Şubesiz';
    branchCounts[b] = (branchCounts[b] || 0) + 1;
    if (r.company_name) companyNames.add(r.company_name);
  });
  const branches = Object.keys(branchCounts).sort((a, b) => a.localeCompare(b, 'tr'));
  const companies = Array.from(companyNames).sort((a, b) => a.localeCompare(b, 'tr'));
  const hasFilter = branch !== 'all' || company !== 'all' || search;

  return (
    <Card className="pol-card border border-border">
      <CardContent className="p-3 md:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-56 max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Dosya adı veya poliçe no ara..." className="pl-9 h-9 text-sm" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <Select value={company} onValueChange={setCompany}>
            <SelectTrigger className="w-48 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              {companies.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" className="h-9 gap-1 text-xs" disabled={!hasFilter}
            onClick={() => { setBranch('all'); setCompany('all'); setSearch(''); }}>
            <RotateCcw className="w-3.5 h-3.5" /> Sıfırla
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Chip active={branch === 'all'} onClick={() => setBranch('all')} label="Tüm Şubeler" count={pending.length} />
          {branches.map(b => (
            <Chip key={b} active={branch === b} onClick={() => setBranch(branch === b ? 'all' : b)} label={b} count={branchCounts[b]} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}