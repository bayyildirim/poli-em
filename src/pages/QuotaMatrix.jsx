import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Grid3X3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import QuotaMatrixTable from '@/components/quota/QuotaMatrixTable';

const CORE_MAIN_TYPES = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];

const getMainPolicyTypeName = (typeName = '') => {
  const t = String(typeName).trim().toLocaleLowerCase('tr-TR');
  if (t.includes('trafik') || t.includes('karayolları motorlu araçlar') || t.includes('zorunlu mali sorumluluk') || t.includes('yeşil kart')) return 'Trafik';
  if (t.includes('kasko')) return 'Kasko';
  if (t.includes('dask') || t.includes('doğal afet')) return 'DASK';
  if (t.includes('konut')) return 'Konut';
  if (t.includes('tamamlayıcı') || t.includes('sağlık')) return 'Sağlık';
  if (t.includes('işyeri')) return 'İşyeri';
  if (t.includes('imm') || t.includes('ihtiyari mali mesuliyet')) return 'İMM';
  if (t.includes('ferdi kaza') || t === 'fk') return 'FK';
  if (t.includes('seyahat')) return 'Seyahat';
  if (t.includes('hayat')) return 'Hayat';
  if (t.includes('nakliyat')) return 'Nakliyat';
  if (t.includes('mali mesuliyet') || t.includes('mesuliyet') || t.includes('işletme sorumluluğu') || t.includes('sorumluluk')) return 'Sorumluluk';
  return String(typeName).trim() || 'Tanımsız';
};

export default function QuotaMatrix() {
  const [hideNumbers, setHideNumbers] = useState(false);
  const [quotas, setQuotas] = useState({});
  const [branchFilter, setBranchFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [startDate, setStartDate] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => { loadQuotasFromDB().then(setQuotas); }, []);

  const { data: branches = [], isLoading: lb } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: lc } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: lr } = useQuery({ queryKey: ['policyRecords'], queryFn: () => base44.entities.PolicyRecord.list('-created_date') });

  const loading = lb || lc || lr;

  const [typeGroupsStr, setTypeGroupsStr] = useState(() => {
    try { return localStorage.getItem('policiesTypeGroups') || '{}'; } catch { return '{}'; }
  });
  useEffect(() => {
    const sync = () => { try { setTypeGroupsStr(localStorage.getItem('policiesTypeGroups') || '{}'); } catch {} };
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('focus', sync); window.removeEventListener('storage', sync); };
  }, []);
  const parsedTypeGroups = useMemo(() => { try { return JSON.parse(typeGroupsStr || '{}'); } catch { return {}; } }, [typeGroupsStr]);

  const getDashboardTypeName = (typeName = '') => {
    const n = String(typeName).trim();
    const l = n.toLocaleLowerCase('tr-TR');
    const match = Object.entries(parsedTypeGroups).find(([, names]) =>
      (names || []).some(name => String(name).trim().toLocaleLowerCase('tr-TR') === l)
    );
    if (match) { const g = getMainPolicyTypeName(match[0]); if (CORE_MAIN_TYPES.includes(g)) return g; }
    const m = getMainPolicyTypeName(n);
    return CORE_MAIN_TYPES.includes(m) ? m : null;
  };

  const getPrimTRY = (r) => {
    const d = r.extracted_data || {};
    let prim = 0;
    if (typeof d['brüt_prim'] === 'number') prim = d['brüt_prim'];
    else if (typeof d['brüt_prim'] === 'string') prim = parseFloat(String(d['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof d['kur'] === 'number' && d['kur'] > 0 ? d['kur'] : 1;
    const result = prim * kur;
    const zeyil = String(d['police_zeyil_adi'] || '').toLocaleLowerCase('tr-TR');
    if (zeyil.includes('iptal')) return -Math.abs(result);
    return result;
  };

  const getRecordDate = (r) => {
    const d = r.extracted_data || {};
    const s = d['tanzim_tarihi'] || d['düzenleme_tarihi'] || d['duzenleme_tarihi'] || d['baslangic_tarihi'] || d['başlangıç_tarihi'] || '';
    if (!s) return null;
    const dt = new Date(s);
    return isNaN(dt.getTime()) ? null : dt;
  };

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  // Filter records by date, branch, company
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      const rd = getRecordDate(r);
      if (startDate) { if (!rd) return false; const s = new Date(startDate); s.setHours(0,0,0,0); if (rd < s) return false; }
      if (endDate) { if (!rd) return false; const e = new Date(endDate); e.setHours(23,59,59,999); if (rd > e) return false; }
      return true;
    });
  }, [records, branchFilter, companyFilter, startDate, endDate]);

  // Filtered branches/companies for display
  const displayBranches = useMemo(() => {
    if (branchFilter !== 'all') return branches.filter(b => b.id === branchFilter);
    const branchIds = new Set(filteredRecords.map(r => r.branch_id));
    return branches.filter(b => branchIds.has(b.id));
  }, [branches, branchFilter, filteredRecords]);

  const displayCompanies = useMemo(() => {
    if (companyFilter !== 'all') return companies.filter(c => c.id === companyFilter);
    const companyIds = new Set(filteredRecords.map(r => r.company_id));
    return companies.filter(c => companyIds.has(c.id));
  }, [companies, companyFilter, filteredRecords]);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-full h-full flex flex-col">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight">Kota Matrisi</h1>
          <p className="text-muted-foreground text-[11px] md:text-sm mt-0.5">Şube × Şirket bazlı trafik kota durumu</p>
        </div>
        <Button variant="outline" size="icon" onClick={() => setHideNumbers(h => !h)}>
          {hideNumbers ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </Button>
      </div>

      <Card className="border-0 shadow-sm flex-1 flex flex-col min-h-0 overflow-hidden">
        <CardHeader className="pb-3 sticky top-0 z-10 bg-card border-b border-border">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Grid3X3 className="w-5 h-5 text-primary" />
              <CardTitle className="text-base font-semibold">Şube × Şirket Kota Durumu</CardTitle>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={branchFilter} onValueChange={setBranchFilter}>
                <SelectTrigger className="w-[160px]"><SelectValue placeholder="Şube seç" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Şubeler</SelectItem>
                  {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={companyFilter} onValueChange={setCompanyFilter}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="Şirket seç" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Şirketler</SelectItem>
                  {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-[150px]" />
              <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-[150px]" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-0 flex-1 min-h-0 overflow-auto">
          <QuotaMatrixTable
            filteredRecords={filteredRecords}
            displayBranches={displayBranches}
            displayCompanies={displayCompanies}
            quotas={quotas}
            getDashboardTypeName={getDashboardTypeName}
            getPrimTRY={getPrimTRY}
            formatPrim={formatPrim}
            hideNumbers={hideNumbers}
            loading={loading}
          />
        </CardContent>
      </Card>
    </div>
  );
}