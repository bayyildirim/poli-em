import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BranchPerformanceTable from '@/components/dashboard/BranchPerformanceTable';
import ProductionShareTable from '@/components/dashboard/ProductionShareTable';
import PullToRefresh from '@/components/mobile/PullToRefresh';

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

export default function Reports() {
  const [hideNumbers, setHideNumbers] = useState(false);
  const { data: branches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => base44.entities.PolicyRecord.list('-created_date') });

  const loading = loadingBranches || loadingCompanies || loadingRecords;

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

  const getDashboardTypeName = (typeName = '') => {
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
  };

  const getPrimTRY = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    const result = prim * kur;
    const zeyilStatus = String(data['police_zeyil_adi'] || '').toLocaleLowerCase('tr-TR');
    if (zeyilStatus.includes('iptal')) {
      return -Math.abs(result);
    }
    return result;
  };

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  const handlePullRefresh = async () => {
    window.location.reload();
  };

  return (
    <PullToRefresh onRefresh={handlePullRefresh}>
    <div className="p-3 md:p-6 space-y-4 md:space-y-6 max-w-7xl mx-auto">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg md:text-3xl font-extrabold text-foreground tracking-tight">Raporlar</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5 md:mt-1.5">Şube performans analizi ve üretim payı raporları</p>
        </div>
        <Button variant="outline" size="icon" onClick={() => setHideNumbers(h => !h)} title={hideNumbers ? 'Sayıları göster' : 'Sayıları gizle'}>
          {hideNumbers ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </Button>
      </div>

      <BranchPerformanceTable
        records={records}
        branches={branches}
        loading={loading}
        getPrimTRY={getPrimTRY}
        hideNumbers={hideNumbers}
      />

      <ProductionShareTable
        records={records}
        branches={branches}
        companies={companies}
        loading={loading}
        getDashboardTypeName={getDashboardTypeName}
        getPrimTRY={getPrimTRY}
        formatPrim={formatPrim}
        hideNumbers={hideNumbers}
      />
    </div>
    </PullToRefresh>
  );
}