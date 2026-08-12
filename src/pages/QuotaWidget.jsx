import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import ProductionShareTable from '@/components/dashboard/ProductionShareTable';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';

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

export default function QuotaWidget() {
  const [quotas, setQuotas] = useState({});

  useEffect(() => {
    loadQuotasFromDB().then(setQuotas);
  }, []);

  const { data: branches = [], isLoading: lb } = useQuery({ queryKey: ['branches-widget'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: lc } = useQuery({ queryKey: ['companies-widget'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: lr } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });

  const loading = lb || lc || lr;

  const [typeGroupsStr, setTypeGroupsStr] = useState(() => {
    try { return localStorage.getItem('policiesTypeGroups') || '{}'; } catch { return '{}'; }
  });

  useEffect(() => {
    const handleSync = () => {
      try {
        const current = localStorage.getItem('policiesTypeGroups') || '{}';
        setTypeGroupsStr(prev => prev !== current ? current : prev);
      } catch {}
    };
    window.addEventListener('focus', handleSync);
    window.addEventListener('storage', handleSync);
    handleSync();
    return () => { window.removeEventListener('focus', handleSync); window.removeEventListener('storage', handleSync); };
  }, []);

  const parsedTypeGroups = useMemo(() => { try { return JSON.parse(typeGroupsStr || '{}'); } catch { return {}; } }, [typeGroupsStr]);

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
    if (zeyilStatus.includes('iptal')) return -Math.abs(result);
    return result;
  };

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  const getRecordDate = (r) => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-2 md:p-4 bg-background min-h-screen">
      <ProductionShareTable
        records={records}
        branches={branches}
        companies={companies}
        loading={loading}
        getDashboardTypeName={getDashboardTypeName}
        getPrimTRY={getPrimTRY}
        formatPrim={formatPrim}
        hideNumbers={false}
        getRecordDate={getRecordDate}
        trafficQuotas={quotas}
      />
    </div>
  );
}