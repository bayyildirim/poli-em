import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import CompanyTrafficQuota, { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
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

export default function QuotaTracking() {
  const [hideNumbers, setHideNumbers] = useState(false);
  const [showTotals, setShowTotals] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    base44.auth.me().then(u => setShowTotals(canSeeTotals(u))).catch(() => {});
  }, []);

  const { data: quotas = {} } = useQuery({ queryKey: ['trafficQuotas'], queryFn: () => loadQuotasFromDB() });

  const handleQuotasChange = (newQuotas) => {
    queryClient.setQueryData(['trafficQuotas'], newQuotas);
  };

  const { data: branches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });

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
          <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight">Şirket Kota Takibi</h1>
          <p className="text-muted-foreground text-[11px] md:text-sm mt-0.5">Şirket bazlı trafik oranı kota takibi</p>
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
        <CompanyTrafficQuota
          companies={companies}
          records={records}
          getDashboardTypeName={getDashboardTypeName}
          getPrimTRY={getPrimTRY}
          loading={loading}
          formatPrim={formatPrim}
          hideNumbers={hideNumbers}
          quotas={quotas}
          onQuotasChange={handleQuotasChange}
          getRecordDate={getRecordDate}
        />
      )}
    </div>
  );
}