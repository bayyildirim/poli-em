import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronDown, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import QuotaAlertsTable from '@/components/quota/QuotaAlertsTable';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';

const CORE_MAIN_TYPES = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];
const HIDDEN_COMPANIES = ['axa', 'unico'];
const ADMIN_ONLY_BRANCHES = ['eğitim', 'merkez'];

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

export default function QuotaAlerts() {
  const [user, setUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const [quotas, setQuotas] = useState({});
  const todayStr = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [quickFilter, setQuickFilter] = useState('today');
  const [selectedBranches, setSelectedBranches] = useState([]);
  const [companyFilter, setCompanyFilter] = useState('all');
  const [minProdThreshold, setMinProdThreshold] = useState('');
  const [minCountThreshold, setMinCountThreshold] = useState('');

  useEffect(() => {
    base44.auth.me().then(u => { setUser(u); setUserLoaded(true); }).catch(() => setUserLoaded(true));
  }, []);
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    loadQuotasFromDB().then(setQuotas);
    base44.entities.AppSettings.filter({ key: 'quota_min_production_threshold' }).then(res => {
      if (res.length > 0) setMinProdThreshold(res[0].value || '');
    }).catch(() => {});
    base44.entities.AppSettings.filter({ key: 'quota_min_count_threshold' }).then(res => {
      if (res.length > 0) setMinCountThreshold(res[0].value || '');
    }).catch(() => {});
  }, []);

  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  const [typeGroupsStr, setTypeGroupsStr] = useState(() => {
    try { return localStorage.getItem('policiesTypeGroups') || '{}'; } catch { return '{}'; }
  });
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

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });

  // Filter completed records by date, branch, company (tanzim tarihi — same as QuotaMatrix)
  // Build set of hidden branch IDs for non-admin users
  const hiddenBranchIds = useMemo(() => {
    if (isAdmin) return new Set();
    return new Set(branches.filter(b => ADMIN_ONLY_BRANCHES.some(h => String(b.name).toLocaleLowerCase('tr-TR').includes(h))).map(b => b.id));
  }, [branches, isAdmin]);

  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      if (hiddenBranchIds.has(r.branch_id)) return false;
      if (selectedBranches.length > 0 && !selectedBranches.includes(r.branch_id)) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      const d = r.extracted_data || {};
      const ds = d['tanzim_tarihi'] || d['düzenleme_tarihi'] || d['duzenleme_tarihi'] || d['baslangic_tarihi'] || d['başlangıç_tarihi'] || '';
      const rd = ds ? new Date(ds) : null;
      if (rd && isNaN(rd.getTime())) return false;
      if (startDate) { if (!rd) return false; const s = new Date(startDate); s.setHours(0,0,0,0); if (rd < s) return false; }
      if (endDate) { if (!rd) return false; const e = new Date(endDate); e.setHours(23,59,59,999); if (rd > e) return false; }
      return true;
    });
  }, [records, startDate, endDate, selectedBranches, companyFilter, hiddenBranchIds]);

  // Only trafik records (excluding zeyil and iptal)
  const alertRecords = useMemo(() => {
    return filteredRecords.filter(r => {
      if (getDashboardTypeName(r.policy_type_name) !== 'Trafik') return false;
      if (r.document_type === 'Zeyil') return false;
      const zeyil = String(r.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      if (zeyil.includes('iptal')) return false;
      return true;
    });
  }, [filteredRecords, getDashboardTypeName]);

  // Compute red cells
  const displayBranches = useMemo(() => {
    const isHidden = (name) => !isAdmin && ADMIN_ONLY_BRANCHES.some(h => String(name).toLocaleLowerCase('tr-TR').includes(h));
    const branchIds = new Set(filteredRecords.map(r => r.branch_id));
    return branches.filter(b => branchIds.has(b.id) && !isHidden(b.name));
  }, [branches, filteredRecords, isAdmin]);

  const displayCompanies = useMemo(() => {
    const isHidden = (name) => HIDDEN_COMPANIES.some(h => String(name).toLocaleLowerCase('tr-TR').includes(h));
    const companyIds = new Set(filteredRecords.map(r => r.company_id));
    return companies.filter(c => {
      if (!companyIds.has(c.id)) return false;
      if (isHidden(c.name)) return false;
      if (!isAdmin && c.visible_to_all === false) return false;
      return true;
    });
  }, [companies, filteredRecords, isAdmin]);

  const isSatisZeyil = (r) => {
    if (r.document_type !== 'Zeyil') return false;
    const zt = String(r.zeyil_type || '').toLocaleLowerCase('tr-TR');
    return zt.includes('satış') || zt.includes('satis');
  };
  const isPolice = (r) => r.document_type !== 'Zeyil';

  // YTD (year-to-date) records for trafik oran calculation — always Jan 1 to today, independent of filters
  const ytdRecords = useMemo(() => {
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const today = new Date(); today.setHours(23, 59, 59, 999);
    return records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      if (hiddenBranchIds.has(r.branch_id)) return false;
      const d = r.extracted_data || {};
      const ds = d['tanzim_tarihi'] || d['düzenleme_tarihi'] || d['duzenleme_tarihi'] || d['baslangic_tarihi'] || d['başlangıç_tarihi'] || '';
      const rd = ds ? new Date(ds) : null;
      if (!rd || isNaN(rd.getTime())) return false;
      return rd >= yearStart && rd <= today;
    });
  }, [records, hiddenBranchIds]);

  // YTD trafik oran per branch-company
  const ytdTrafikOranMap = useMemo(() => {
    const map = {};
    const allBranchIds = new Set(ytdRecords.map(r => r.branch_id));
    const allCompanyIds = new Set(ytdRecords.map(r => r.company_id));
    allBranchIds.forEach(branchId => {
      allCompanyIds.forEach(companyId => {
        const recs = ytdRecords.filter(r => r.branch_id === branchId && r.company_id === companyId);
        if (recs.length === 0) return;
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikPrim = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik').reduce((s, r) => s + getPrimTRY(r), 0);
        const oran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
        map[`${branchId}__${companyId}`] = parseFloat(oran.toFixed(1));
      });
    });
    return map;
  }, [ytdRecords, getPrimTRY, getDashboardTypeName]);

  // Map of branch_id -> extra_quota_percent
  const branchExtraQuotaMap = useMemo(() => {
    const map = {};
    branches.forEach(b => {
      if (typeof b.extra_quota_percent === 'number') map[b.id] = b.extra_quota_percent;
    });
    return map;
  }, [branches]);

  // Red cells are determined using YTD data (not the filtered date range)
  const redCells = useMemo(() => {
    const cells = [];
    const allBranches = new Set(ytdRecords.map(r => r.branch_id));
    const allCompanies = new Set(ytdRecords.map(r => r.company_id));

    const ytdBranchTotals = {};
    allBranches.forEach(branchId => {
      ytdBranchTotals[branchId] = ytdRecords.filter(r => r.branch_id === branchId).reduce((s, r) => s + getPrimTRY(r), 0);
    });

    allCompanies.forEach(companyId => {
      const quotaNum = parseFloat(quotas[companyId]);
      if (isNaN(quotaNum) || quotaNum <= 0 || quotaNum >= 100) return;

      allBranches.forEach(branchId => {
        const extraQuota = branchExtraQuotaMap[branchId] || 0;
        const effectiveQuota = quotaNum + extraQuota;
        if (effectiveQuota >= 100) return; // ek kota ile %100'ü aşıyorsa anlamsız

        const recs = ytdRecords.filter(r => r.branch_id === branchId && r.company_id === companyId);
        if (recs.length === 0) return;
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = Math.max(0, trafikRecs.filter(isPolice).length - trafikRecs.filter(isSatisZeyil).length);
        const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;

        if (trafikOran <= effectiveQuota) return; // not over quota

        const branchTotal = ytdBranchTotals[branchId] || 0;
        const trafikPayOrani = branchTotal > 0 ? (trafikPrim / branchTotal) * 100 : 0;
        const isLowShare = hasMinThreshold && trafikPayOrani < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;
        const isSoftOver = isLowShare && isLowCount;

        if (!isSoftOver) {
          cells.push({ branchId, companyId, trafikOran: parseFloat(trafikOran.toFixed(1)) });
        }
      });
    });
    return cells;
  }, [ytdRecords, quotas, getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum, branchExtraQuotaMap]);

  const branchMap = useMemo(() => {
    const m = {};
    branches.forEach(b => { m[b.id] = b.name; });
    return m;
  }, [branches]);

  const companyMap = useMemo(() => {
    const m = {};
    companies.forEach(c => { m[c.id] = c.name; });
    return m;
  }, [companies]);

  // Count visible alert records for header badge
  const redCellSet = new Set((redCells || []).map(c => `${c.branchId}__${c.companyId}`));
  const visibleAlertCount = alertRecords.filter(r => redCellSet.has(`${r.branch_id}__${r.company_id}`)).length;

  return (
    <div className="p-3 md:p-4 space-y-3">
      <div className="flex items-center gap-2 flex-wrap bg-card rounded-lg border border-border px-3 py-2">
        <AlertTriangle className="w-4 h-4 text-red-500" />
        <span className="text-sm font-bold">Kota Uyarıları</span>
        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">{visibleAlertCount} poliçe</Badge>
        <div className="h-5 w-px bg-border hidden sm:block" />
        <Popover>
          <PopoverTrigger asChild>
            <button className="flex items-center gap-1 h-7 px-2 rounded-md border border-input bg-background text-xs hover:bg-accent transition-colors min-w-[130px]">
              <span className="truncate">
                {selectedBranches.length === 0
                  ? 'Tüm Şubeler'
                  : selectedBranches.length === 1
                    ? (branchMap[selectedBranches[0]] || 'Şube')
                    : `${selectedBranches.length} Şube`}
              </span>
              {selectedBranches.length > 0 && (
                <X className="w-3 h-3 text-muted-foreground hover:text-foreground shrink-0 ml-auto" onClick={(e) => { e.stopPropagation(); setSelectedBranches([]); }} />
              )}
              <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-48 p-2" align="start">
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {branches
                .filter(b => isAdmin || !ADMIN_ONLY_BRANCHES.some(h => String(b.name).toLocaleLowerCase('tr-TR').includes(h)))
                .map(b => (
                  <label key={b.id} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted cursor-pointer text-xs">
                    <Checkbox
                      checked={selectedBranches.includes(b.id)}
                      onCheckedChange={(checked) => {
                        setSelectedBranches(prev =>
                          checked ? [...prev, b.id] : prev.filter(id => id !== b.id)
                        );
                      }}
                      className="h-3.5 w-3.5"
                    />
                    {b.name}
                  </label>
                ))}
            </div>
          </PopoverContent>
        </Popover>
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger className="w-[130px] h-7 text-xs"><SelectValue placeholder="Şirket" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Şirketler</SelectItem>
            {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="h-5 w-px bg-border hidden sm:block" />
        <div className="flex items-center gap-1">
          {[
            { key: 'today', label: 'Bugün' },
            { key: 'week', label: 'Bu Hafta' },
            { key: 'month', label: 'Bu Ay' },
            { key: 'year', label: 'Bu Yıl' },
            { key: 'custom', label: 'Özel' },
          ].map(f => (
            <button
              key={f.key}
              onClick={() => {
                setQuickFilter(f.key);
                const now = new Date();
                const t = now.toISOString().slice(0, 10);
                if (f.key === 'today') { setStartDate(t); setEndDate(t); }
                else if (f.key === 'week') {
                  const day = now.getDay();
                  const diff = day === 0 ? 6 : day - 1;
                  const mon = new Date(now);
                  mon.setDate(now.getDate() - diff);
                  setStartDate(mon.toISOString().slice(0, 10));
                  setEndDate(t);
                }
                else if (f.key === 'month') { setStartDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`); setEndDate(t); }
                else if (f.key === 'year') { setStartDate(`${now.getFullYear()}-01-01`); setEndDate(t); }
              }}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${quickFilter === f.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {quickFilter === 'custom' && (
          <>
            <Input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setQuickFilter('custom'); }} className="w-[130px] h-7 text-xs" />
            <span className="text-xs text-muted-foreground">—</span>
            <Input type="date" value={endDate} onChange={e => { setEndDate(e.target.value); setQuickFilter('custom'); }} className="w-[130px] h-7 text-xs" />
          </>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-32">
          <div className="w-6 h-6 border-2 border-slate-200 border-t-slate-600 rounded-full animate-spin" />
        </div>
      ) : (
        <QuotaAlertsTable
          records={alertRecords}
          branchMap={branchMap}
          companyMap={companyMap}
          quotas={quotas}
          getRecordDate={getRecordDate}
          getPrimTRY={getPrimTRY}
          redCells={redCells}
        />
      )}
    </div>
  );
}