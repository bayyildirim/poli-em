import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ProductionShareTable from '@/components/dashboard/ProductionShareTable';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { canSeeTotals } from '@/lib/permissions';

const CORE_MAIN_TYPES = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];

const getMainPolicyTypeName = (typeName = '') => {
  const normalizedTypeName = String(typeName).trim();
  const tLower = normalizedTypeName.toLocaleLowerCase('tr-TR');
  if (tLower.includes('trafik') || tLower.includes('karayolları motorlu araçlar') || tLower.includes('zorunlu mali sorumluluk') || tLower.includes('yeşil kart')) return 'Trafik';
  if (tLower.includes('kasko')) return 'Kasko';
  if (tLower.includes('dask') || tLower.includes('doğal afet')) return 'DASK';
  if (tLower.includes('konut')) return 'Konut';
  if (tLower.includes('tamamlayıcı') || tLower.includes('sağlık')) return 'Sağlık';
  if (tLower.includes('işyeri')) return 'İşyeri';
  if (tLower.includes('imm') || tLower.includes('ihtiyari mali mesuliyet')) return 'İMM';
  if (tLower.includes('ferdi kaza') || tLower === 'fk') return 'FK';
  if (tLower.includes('seyahat')) return 'Seyahat';
  if (tLower.includes('hayat')) return 'Hayat';
  if (tLower.includes('nakliyat')) return 'Nakliyat';
  if (tLower.includes('mali mesuliyet') || tLower.includes('mesuliyet') || tLower.includes('işletme sorumluluğu') || tLower.includes('sorumluluk')) return 'Sorumluluk';
  return normalizedTypeName || 'Tanımsız';
};

export default function ProductionShare() {
  const [hideNumbers, setHideNumbers] = useState(false);
  const [lockedBranchId, setLockedBranchId] = useState(null);
  const [showTotals, setShowTotals] = useState(true);

  const { data: quotas = {} } = useQuery({ queryKey: ['trafficQuotas'], queryFn: () => loadQuotasFromDB() });

  const { data: allBranches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: allRecords = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });

  const loading = loadingBranches || loadingCompanies || loadingRecords;

  // Admin olmayan kullanıcıları kendi şubelerine kilitle (MERKEZ hariç)
  useEffect(() => {
    let cancelled = false;
    base44.auth.me().then(u => {
      if (cancelled || !u) return;
      setShowTotals(canSeeTotals(u));
      if (u.role !== 'admin') {
        const userBranch = u.branch_name || u.data?.branch_name || '';
        const userBranchId = u.branch_id || u.data?.branch_id;
        if (userBranch !== 'MERKEZ' && userBranchId) setLockedBranchId(userBranchId);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const branches = useMemo(
    () => lockedBranchId ? allBranches.filter(b => b.id === lockedBranchId) : allBranches,
    [allBranches, lockedBranchId]
  );
  const records = useMemo(
    () => lockedBranchId ? allRecords.filter(r => r.branch_id === lockedBranchId) : allRecords,
    [allRecords, lockedBranchId]
  );

  const [typeGroupsStr, setTypeGroupsStr] = useState(() => {
    try { return localStorage.getItem('policiesTypeGroups') || '{}'; } catch { return '{}'; }
  });

  useEffect(() => {
    const handleSync = () => {
      try {
        const current = localStorage.getItem('policiesTypeGroups') || '{}';
        setTypeGroupsStr(prev => prev !== current ? current : prev);
      } catch { /* ignore */ }
    };
    window.addEventListener('focus', handleSync);
    window.addEventListener('storage', handleSync);
    handleSync();
    return () => {
      window.removeEventListener('focus', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const parsedTypeGroups = useMemo(() => {
    try { return JSON.parse(typeGroupsStr || '{}'); } catch { return {}; }
  }, [typeGroupsStr]);

  const getDashboardTypeName = useCallback((typeName = '') => {
    const normalizedTypeName = String(typeName).trim();
    const lowerTypeName = normalizedTypeName.toLocaleLowerCase('tr-TR');
    const matchedGroup = Object.entries(parsedTypeGroups).find(([, typeNames]) =>
      (typeNames || []).some((name) => String(name).trim().toLocaleLowerCase('tr-TR') === lowerTypeName)
    );
    if (matchedGroup) {
      const groupedMainTypeName = getMainPolicyTypeName(matchedGroup[0]);
      if (CORE_MAIN_TYPES.includes(groupedMainTypeName)) return groupedMainTypeName;
    }
    const mainTypeName = getMainPolicyTypeName(normalizedTypeName);
    return CORE_MAIN_TYPES.includes(mainTypeName) ? mainTypeName : null;
  }, [parsedTypeGroups]);

  const getPrimTRY = useCallback((r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    const result = prim * kur;
    const zeyilStatus = String(data['police_zeyil_adi'] || '').toLocaleLowerCase('tr-TR');
    if (zeyilStatus.includes('iptal')) return -Math.abs(result);
    return result;
  }, []);

  const formatPrim = useCallback((val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺', []);

  const getRecordDate = useCallback((r) => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  }, []);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-full">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight">Trafik Üretim Payı</h1>
          <p className="text-muted-foreground text-[11px] md:text-sm mt-0.5">Şube bazlı trafik üretim payı ve kota takibi</p>
        </div>
        <Button variant="outline" size="icon" onClick={() => setHideNumbers(h => !h)} title={hideNumbers ? 'Sayıları göster' : 'Sayıları gizle'}>
          {hideNumbers ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </Button>
      </div>

      {!showTotals ? (
        <div className="bg-card rounded-lg border border-border p-8 text-center text-muted-foreground text-sm">
          Bu sayfaya erişim yetkiniz bulunmuyor. Toplam/özet rakamlar yalnızca tek şubeye atanmış kullanıcılar ve yöneticiler tarafından görüntülenebilir.
        </div>
      ) : (
        <ProductionShareTable
          records={records}
          branches={branches}
          companies={companies}
          loading={loading}
          getDashboardTypeName={getDashboardTypeName}
          getPrimTRY={getPrimTRY}
          formatPrim={formatPrim}
          hideNumbers={hideNumbers}
          getRecordDate={getRecordDate}
          trafficQuotas={quotas}
          fixedMainType="Trafik"
        />
      )}
    </div>
  );
}