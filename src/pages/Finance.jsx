import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { getPrimTRY, getRecordDateObj } from '@/lib/utils';
import { getMainPolicyTypeName } from '@/lib/mainTypeUtils';
import { useAuth } from '@/lib/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2, ShieldAlert } from 'lucide-react';
import FinanceFilters from '@/components/finance/FinanceFilters';
import FinanceKpiCards from '@/components/finance/FinanceKpiCards';
import FinanceCommissionSection from '@/components/finance/FinanceCommissionSection';
import PremiumShareList from '@/components/finance/PremiumShareList';
import CurrencyBreakdown from '@/components/finance/CurrencyBreakdown';

const groupRecords = (records, keyFn) => {
  const map = {};
  records.forEach(r => {
    const key = keyFn(r) || 'Tanımsız';
    if (!map[key]) map[key] = { name: key, count: 0, prim: 0 };
    map[key].count += 1;
    map[key].prim += r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
  });
  return Object.values(map).sort((a, b) => b.prim - a.prim);
};

export default function Finance() {
  const { user } = useAuth();
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [filterYear, setFilterYear] = useState(String(new Date().getFullYear()));
  const [filterMonth, setFilterMonth] = useState('all');
  const [hideNumbers, setHideNumbers] = useState(false);

  const { data: allRecords = [], isLoading } = useQuery({
    queryKey: ['policyRecords'],
    queryFn: () => loadAllPolicyRecords(),
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: () => base44.entities.Branch.list(),
  });

  const mask = (val) => (hideNumbers ? '•••••' : val);
  const formatPrim = (val) => `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val)} ₺`;

  const availableYears = useMemo(() => {
    const years = new Set();
    allRecords.forEach(r => {
      const d = getRecordDateObj(r);
      if (d) years.add(d.getFullYear());
    });
    years.add(new Date().getFullYear());
    return [...years].sort((a, b) => b - a);
  }, [allRecords]);

  const records = useMemo(() => allRecords.filter(r => {
    if (selectedBranch !== 'all' && r.branch_id !== selectedBranch) return false;
    const d = getRecordDateObj(r);
    if (!d) return filterYear === 'all' && filterMonth === 'all';
    if (filterYear !== 'all' && d.getFullYear() !== Number(filterYear)) return false;
    if (filterMonth !== 'all' && d.getMonth() !== Number(filterMonth)) return false;
    return true;
  }), [allRecords, selectedBranch, filterYear, filterMonth]);

  const companyRows = useMemo(() => groupRecords(records, r => r.company_name), [records]);
  const mainTypeRows = useMemo(() => groupRecords(records, r => getMainPolicyTypeName(r.policy_type_name)), [records]);
  const totalPrim = useMemo(
    () => records.reduce((s, r) => s + (r.extraction_status === 'completed' ? getPrimTRY(r) : 0), 0),
    [records]
  );

  if (user && user.role !== 'admin') {
    return (
      <div className="p-6 flex items-center justify-center min-h-[60vh]">
        <Card className="border border-border shadow-sm max-w-md">
          <CardContent className="p-6 flex flex-col items-center text-center gap-2">
            <ShieldAlert className="w-8 h-8 text-destructive" />
            <p className="font-semibold text-foreground">Bu sayfa yalnızca yöneticilere açıktır</p>
            <p className="text-sm text-muted-foreground">Finans verilerini görmek için yönetici yetkisi gerekir.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 w-full mx-auto">
      <FinanceFilters
        selectedBranch={selectedBranch}
        onBranchChange={setSelectedBranch}
        branches={branches}
        filterYear={filterYear}
        onYearChange={setFilterYear}
        filterMonth={filterMonth}
        onMonthChange={setFilterMonth}
        availableYears={availableYears}
        hideNumbers={hideNumbers}
        onToggleNumbers={() => setHideNumbers(h => !h)}
        onReset={() => { setSelectedBranch('all'); setFilterYear(String(new Date().getFullYear())); setFilterMonth('all'); }}
      />

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <FinanceKpiCards records={records} formatPrim={formatPrim} mask={mask} />

          <FinanceCommissionSection
            filterYear={filterYear}
            filterMonth={filterMonth}
            selectedBranch={selectedBranch}
            companyRows={companyRows}
            totalPrim={totalPrim}
            formatPrim={formatPrim}
            mask={mask}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PremiumShareList title="Şirket Bazlı Prim" items={companyRows} formatPrim={formatPrim} mask={mask} />
            <PremiumShareList title="Branş Bazlı Prim" items={mainTypeRows} formatPrim={formatPrim} mask={mask} />
          </div>

          <CurrencyBreakdown records={records} formatPrim={formatPrim} mask={mask} />
        </>
      )}
    </div>
  );
}