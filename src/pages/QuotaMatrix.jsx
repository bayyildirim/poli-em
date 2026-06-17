import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Grid3X3, Check, X, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import QuotaMatrixTable from '@/components/quota/QuotaMatrixTable';
import QuotaCardView from '@/components/quota/QuotaCardView';
import QuotaBranchCards from '@/components/quota/QuotaBranchCards';
import QuotaStatusChanges from '@/components/quota/QuotaStatusChanges';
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

export default function QuotaMatrix() {
  const [user, setUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  useEffect(() => {
    base44.auth.me().then(u => {
      setUser(u);
      // Non-admin, non-MERKEZ kullanıcıları otomatik olarak kendi + ek şubelerine filtrele
      if (u && u.role !== 'admin') {
        const userBranch = u.branch_name || u.data?.branch_name || '';
        const userBranchId = u.branch_id || u.data?.branch_id;
        const extraIds = u.extra_branch_ids || u.data?.extra_branch_ids || [];
        if (userBranch !== 'MERKEZ' && userBranchId) {
          setSelectedBranches([userBranchId, ...(Array.isArray(extraIds) ? extraIds : [])]);
        }
      } else if (u) {
        // Admin / MERKEZ: kendi şubesi tanımlıysa varsayılan olarak kendi şubesi seçili gelsin
        const ownBranchId = u.branch_id || u.data?.branch_id;
        if (ownBranchId) {
          setSelectedBranches([ownBranchId]);
        }
      }
      setUserLoaded(true);
    }).catch(() => { setUserLoaded(true); });
  }, []);
  const isAdmin = user?.role === 'admin';
  const userBranchName = user?.branch_name || user?.data?.branch_name || '';
  const canSeeAdminBranches = isAdmin || userBranchName === 'MERKEZ';
  const userExtraBranchIds = useMemo(() => {
    const e = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
    return Array.isArray(e) ? e : [];
  }, [user]);
  const hasExtraBranches = userExtraBranchIds.length > 0;
  // Bu kullanıcının görebileceği şube id'leri (kendi + ek), admin/MERKEZ ise null = sınırsız
  const allowedBranchIds = useMemo(() => {
    if (canSeeAdminBranches) return null;
    const own = user?.branch_id || user?.data?.branch_id;
    return new Set([own, ...userExtraBranchIds].filter(Boolean));
  }, [canSeeAdminBranches, user, userExtraBranchIds]);

  const [hideNumbers, setHideNumbers] = useState(false);
  const [hideCompanyNames, setHideCompanyNames] = useState(false);
  const [quotas, setQuotas] = useState({});
  const [selectedBranches, setSelectedBranches] = useState([]);
  const [branchPopoverOpen, setBranchPopoverOpen] = useState(false);
  const [branchSearch, setBranchSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [startDate, setStartDate] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [minProdThreshold, setMinProdThreshold] = useState('');
  const [minCountThreshold, setMinCountThreshold] = useState('');

  const reloadSettings = () => {
    loadQuotasFromDB().then(setQuotas);
    base44.entities.AppSettings.filter({ key: 'quota_min_production_threshold' }).then(res => {
      if (res.length > 0) setMinProdThreshold(res[0].value || '');
    }).catch(() => {});
    base44.entities.AppSettings.filter({ key: 'quota_min_count_threshold' }).then(res => {
      if (res.length > 0) setMinCountThreshold(res[0].value || '');
    }).catch(() => {});
  };

  useEffect(() => {
    reloadSettings();
  }, []);

  // Real-time: kota veya eşik değiştiğinde matrisi güncelle
  useEffect(() => {
    const unsubQuota = base44.entities.TrafficQuota.subscribe(() => {
      loadQuotasFromDB().then(setQuotas);
    });
    const unsubSettings = base44.entities.AppSettings.subscribe(() => {
      base44.entities.AppSettings.filter({ key: 'quota_min_production_threshold' }).then(res => {
        if (res.length > 0) setMinProdThreshold(res[0].value || '');
      }).catch(() => {});
      base44.entities.AppSettings.filter({ key: 'quota_min_count_threshold' }).then(res => {
        if (res.length > 0) setMinCountThreshold(res[0].value || '');
      }).catch(() => {});
    });
    return () => { unsubQuota(); unsubSettings(); };
  }, []);

  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  const { data: branches = [], isLoading: lb } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: lc } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: lr } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });

  const loading = lb || lc || lr || !userLoaded;

  // Tek şubeye kilitli (admin/MERKEZ değil, ek şubesi olmayan) kullanıcılar için kart görünümü
  const isSingleBranchUser = userLoaded && !canSeeAdminBranches && !hasExtraBranches;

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

  // Build set of hidden branch IDs (admin ve MERKEZ kullanıcıları MERKEZ + EĞİTİM şubelerini de görebilir)
  // Kullanıcının izinli şubeleri (kendi + ek şubeler) gizleme listesinden muaf tutulur
  const hiddenBranchIds = useMemo(() => {
    if (canSeeAdminBranches) return new Set();
    return new Set(
      branches
        .filter(b => ADMIN_ONLY_BRANCHES.some(h => String(b.name).toLocaleLowerCase('tr-TR').includes(h)))
        .filter(b => !allowedBranchIds || !allowedBranchIds.has(b.id))
        .map(b => b.id)
    );
  }, [branches, canSeeAdminBranches, allowedBranchIds]);

  // Filter records by date, branch, company
  const filteredRecords = useMemo(() => {
    // Kullanıcı yüklenmeden filtreleme yapma — yoksa kısa süre tüm veriler görünür
    if (!userLoaded) return [];
    return records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      if (hiddenBranchIds.has(r.branch_id)) return false;
      if (selectedBranches.length > 0 && !selectedBranches.includes(r.branch_id)) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      const rd = getRecordDate(r);
      if (startDate) { if (!rd) return false; const s = new Date(startDate); s.setHours(0,0,0,0); if (rd < s) return false; }
      if (endDate) { if (!rd) return false; const e = new Date(endDate); e.setHours(23,59,59,999); if (rd > e) return false; }
      return true;
    });
  }, [records, selectedBranches, companyFilter, startDate, endDate, hiddenBranchIds, userLoaded]);

  // Filtered branches/companies for display
  const displayBranches = useMemo(() => {
    if (selectedBranches.length > 0) return branches.filter(b => selectedBranches.includes(b.id));
    const branchIds = new Set(filteredRecords.map(r => r.branch_id));
    return branches.filter(b => branchIds.has(b.id) && !hiddenBranchIds.has(b.id));
  }, [branches, selectedBranches, filteredRecords, hiddenBranchIds]);

  const displayCompanies = useMemo(() => {
    const isHidden = (name) => HIDDEN_COMPANIES.some(h => String(name).toLocaleLowerCase('tr-TR').includes(h));
    if (companyFilter !== 'all') return companies.filter(c => c.id === companyFilter);
    const companyIds = new Set(filteredRecords.map(r => r.company_id));
    return companies.filter(c => {
      if (!companyIds.has(c.id)) return false;
      if (isHidden(c.name)) return false;
      if (!isAdmin && c.visible_to_all === false) return false;
      return true;
    });
  }, [companies, companyFilter, filteredRecords, isAdmin]);

  return (
    <div className="p-2 md:p-3 flex flex-col h-[calc(100vh-160px)] md:h-[calc(100vh-52px)] overflow-hidden">
      <div className="flex items-center gap-1.5 md:gap-2 mb-2 shrink-0 flex-wrap bg-card rounded-xl border border-primary/20 shadow-md px-2 md:px-3 py-2 md:py-2.5 ring-1 ring-primary/5">
        <div className="flex items-center gap-1.5 mr-1 md:mr-2 bg-primary/10 rounded-lg px-2 py-1">
          <Grid3X3 className="w-4 h-4 text-primary" />
          <span className="text-xs md:text-sm font-bold text-primary tracking-tight">Kota Matrisi</span>
        </div>
        <div className="h-5 w-px bg-border hidden sm:block" />
        {(isAdmin || (user?.branch_name || user?.data?.branch_name) === 'MERKEZ' || hasExtraBranches) ? (
          <Popover open={branchPopoverOpen} onOpenChange={setBranchPopoverOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-8 text-xs min-w-[130px] justify-between gap-1 border-primary/30 font-medium hover:bg-primary/5 hover:border-primary/50">
                {selectedBranches.length === 0 ? 'Tüm Şubeler' : selectedBranches.length === 1 ? branches.find(b => b.id === selectedBranches[0])?.name || '1 şube' : `${selectedBranches.length} şube`}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-0 overflow-hidden" align="start">
              {(() => {
                const visibleBranches = branches
                  .filter(b => !allowedBranchIds || allowedBranchIds.has(b.id))
                  .filter(b => canSeeAdminBranches || !hiddenBranchIds.has(b.id))
                  .filter(b => !branchSearch || String(b.name || '').toLocaleLowerCase('tr-TR').includes(branchSearch.toLocaleLowerCase('tr-TR')))
                  .sort((a, b) => {
                    const na = (a.name || '').toLocaleUpperCase('tr-TR');
                    const nb = (b.name || '').toLocaleUpperCase('tr-TR');
                    const rank = (n) => n.includes('ŞUBE') ? 0 : (n.startsWith('TSY') ? 1 : 2);
                    const ra = rank(na); const rb = rank(nb);
                    if (ra !== rb) return ra - rb;
                    return na.localeCompare(nb, 'tr');
                  });
                return (
                  <>
                    <div className="flex items-center justify-between px-3 py-2 border-b">
                      <span className="text-xs font-bold text-foreground">Şube Seç</span>
                      {selectedBranches.length > 0 && (
                        <button
                          type="button"
                          className="text-[10px] font-semibold text-primary hover:underline"
                          onClick={() => setSelectedBranches([])}
                        >
                          Temizle
                        </button>
                      )}
                    </div>
                    <div className="p-2 border-b">
                      <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                        <Input
                          autoFocus
                          value={branchSearch}
                          onChange={e => setBranchSearch(e.target.value)}
                          placeholder="Şube ara..."
                          className="h-7 text-xs pl-7"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-primary hover:bg-accent border-b"
                      onClick={() => { setSelectedBranches(allowedBranchIds ? Array.from(allowedBranchIds) : []); setBranchPopoverOpen(false); }}
                    >
                      <Grid3X3 className="w-3.5 h-3.5" />
                      {allowedBranchIds ? 'Tüm Şubelerim' : 'Tüm Şubeler'}
                    </button>
                    <div className="max-h-60 overflow-auto py-1">
                      {visibleBranches.length === 0 && (
                        <div className="px-3 py-4 text-center text-xs text-muted-foreground">Şube bulunamadı</div>
                      )}
                      {visibleBranches.map(b => {
                        const checked = selectedBranches.includes(b.id);
                        return (
                          <div
                            key={b.id}
                            className={`group flex items-center gap-2 px-3 py-1.5 mx-1 rounded-md cursor-pointer transition-colors ${checked ? 'bg-accent' : 'hover:bg-muted'}`}
                            onClick={() => {
                              if (checked) setSelectedBranches(prev => prev.filter(id => id !== b.id));
                              else setSelectedBranches(prev => [...prev, b.id]);
                            }}
                          >
                            <Checkbox checked={checked} className="pointer-events-none" />
                            <span className={`text-xs flex-1 truncate ${checked ? 'font-semibold text-accent-foreground' : 'text-foreground'}`}>{b.name}</span>
                            <button
                              type="button"
                              className="text-[10px] font-medium text-primary opacity-0 group-hover:opacity-100 hover:underline px-1 shrink-0"
                              onClick={(e) => { e.stopPropagation(); setSelectedBranches([b.id]); setBranchPopoverOpen(false); }}
                            >
                              yalnız bu
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </PopoverContent>
          </Popover>
        ) : (
          <span className="text-xs font-medium text-muted-foreground px-2">{user?.branch_name || user?.data?.branch_name || ''}</span>
        )}
        <Select value={companyFilter} onValueChange={(v) => {
          setCompanyFilter(v);
          // Bir şirket seçilince, yetkisi varsa tüm şubeler seçili gelsin (filtre temizlenir = tümü)
          if (v !== 'all') {
            if (canSeeAdminBranches) setSelectedBranches([]);
            else if (allowedBranchIds) setSelectedBranches(Array.from(allowedBranchIds));
          }
        }}>
          <SelectTrigger className="w-[130px] h-8 text-xs border-primary/30 font-medium"><SelectValue placeholder="Şirket" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Şirketler</SelectItem>
            {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="h-5 w-px bg-border hidden sm:block" />
        <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-[120px] md:w-[140px] h-8 text-xs border-primary/30" />
        <span className="text-xs text-muted-foreground hidden sm:inline">—</span>
        <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-[120px] md:w-[140px] h-8 text-xs border-primary/30" />
        {!isAdmin && (
          <Button variant="outline" size="sm" className="h-7 text-xs shrink-0 gap-1" onClick={() => setHideCompanyNames(h => !h)}>
            {hideCompanyNames ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            Şirketler
          </Button>
        )}
        <Button variant="outline" size="icon" className="h-7 w-7 shrink-0" onClick={() => setHideNumbers(h => !h)}>
          {hideNumbers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </Button>
      </div>

      <div className="flex-1 min-h-0 rounded-xl border-0 shadow-sm bg-card overflow-auto">
        {selectedBranches.length === 1 ? (
          <QuotaCardView
            filteredRecords={filteredRecords}
            branch={branches.find(b => b.id === selectedBranches[0])}
            displayCompanies={displayCompanies}
            quotas={quotas}
            getDashboardTypeName={getDashboardTypeName}
            getPrimTRY={getPrimTRY}
            formatPrim={formatPrim}
            hideNumbers={hideNumbers}
            hideCompanyNames={hideCompanyNames}
            loading={loading}
          />
        ) : companyFilter !== 'all' && displayCompanies.length === 1 ? (
          <QuotaBranchCards
            filteredRecords={filteredRecords}
            displayBranches={displayBranches}
            company={displayCompanies[0]}
            quota={quotas[displayCompanies[0].id]}
            getDashboardTypeName={getDashboardTypeName}
            getPrimTRY={getPrimTRY}
            formatPrim={formatPrim}
            hideNumbers={hideNumbers}
            loading={loading}
          />
        ) : (
          <QuotaMatrixTable
            filteredRecords={filteredRecords}
            displayBranches={displayBranches}
            displayCompanies={displayCompanies}
            quotas={quotas}
            getDashboardTypeName={getDashboardTypeName}
            getPrimTRY={getPrimTRY}
            formatPrim={formatPrim}
            hideNumbers={hideNumbers}
            hideCompanyNames={hideCompanyNames}
            loading={loading}
            isFilterMode={selectedBranches.length > 0 || companyFilter !== 'all'}
          />
        )}
      </div>

      {!loading && (
        <div className="shrink-0 mt-2 rounded-xl border-0 shadow-sm bg-card px-3 py-2 max-h-[200px] overflow-auto">
          <QuotaStatusChanges
            filteredRecords={filteredRecords}
            displayBranches={displayBranches}
            displayCompanies={displayCompanies}
            quotas={quotas}
            getDashboardTypeName={getDashboardTypeName}
            getPrimTRY={getPrimTRY}
            minThresholdNum={minThresholdNum}
            hasMinThreshold={hasMinThreshold}
            minCountNum={minCountNum}
            hasMinCount={hasMinCount}
          />
        </div>
      )}
    </div>
  );
}