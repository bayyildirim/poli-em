import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import QuotaAlertsTable from '@/components/quota/QuotaAlertsTable';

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

export default function QuotaAlerts() {
  const [user, setUser] = useState(null);
  const [quotas, setQuotas] = useState({});
  const [startDate, setStartDate] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [branchFilter, setBranchFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [minProdThreshold, setMinProdThreshold] = useState('');
  const [minCountThreshold, setMinCountThreshold] = useState('');

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    loadQuotasFromDB().then(setQuotas);
    base44.entities.AppSettings.filter({ key: 'quota_min_production_threshold' }).then(res => {
      if (res.length > 0) setMinProdThreshold(res[0].value || '');
    }).catch(() => {});
    base44.entities.AppSettings.filter({ key: 'quota_min_count_threshold' }).then(res => {
      if (res.length > 0) setMinCountThreshold(res[0].value || '');
    }).catch(() => {});
  }, []);

  const { data: branches = [], isLoading: lb } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: lc } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: lr } = useQuery({ queryKey: ['policyRecords'], queryFn: () => base44.entities.PolicyRecord.list('-created_date') });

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
    return prim * kur;
  };

  const getRecordDate = (r) => {
    const d = r.extracted_data || {};
    const s = d['tanzim_tarihi'] || d['düzenleme_tarihi'] || d['duzenleme_tarihi'] || d['baslangic_tarihi'] || d['başlangıç_tarihi'] || '';
    if (!s) return null;
    const dt = new Date(s);
    return isNaN(dt.getTime()) ? null : dt;
  };

  const loading = lb || lc || lr;

  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  // Tarih filtrelenmis tum completed kayitlar
  const dateFilteredRecords = useMemo(() => {
    return records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      const rd = getRecordDate(r);
      if (startDate) { if (!rd) return false; const s = new Date(startDate); s.setHours(0,0,0,0); if (rd < s) return false; }
      if (endDate) { if (!rd) return false; const e = new Date(endDate); e.setHours(23,59,59,999); if (rd > e) return false; }
      return true;
    });
  }, [records, startDate, endDate]);

  // Hangi şube+şirket hücreleri kırmızıda?
  const redCells = useMemo(() => {
    const isSatisZeyil = (r) => {
      if (r.document_type !== 'Zeyil') return false;
      const zt = String(r.zeyil_type || '').toLocaleLowerCase('tr-TR');
      return zt.includes('satış') || zt.includes('satis');
    };
    const isPolice = (r) => r.document_type !== 'Zeyil';
    const calcCount = (trafikRecs) => Math.max(0, trafikRecs.filter(isPolice).length - trafikRecs.filter(isSatisZeyil).length);

    const redMap = {};

    // Toplam branch prim (tüm şubeler)
    const branchTotals = {};
    branches.forEach(branch => {
      const recs = dateFilteredRecords.filter(r => r.branch_id === branch.id);
      branchTotals[branch.id] = recs.reduce((s, r) => s + getPrimTRY(r), 0);
    });

    companies.forEach(company => {
      const quotaNum = parseFloat(quotas[company.id]);
      if (!quotaNum || quotaNum <= 0 || quotaNum >= 100) return;

      branches.forEach(branch => {
        const recs = dateFilteredRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = calcCount(trafikRecs);
        const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
        const branchTotal = branchTotals[branch.id] || 0;
        const trafikPayOrani = branchTotal > 0 ? (trafikPrim / branchTotal) * 100 : 0;
        const isLowShare = hasMinThreshold && trafikPayOrani < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;

        const isOver = trafikOran > quotaNum;
        if (isOver) {
          const isSoftOver = isLowShare && isLowCount;
          if (!isSoftOver) {
            const key = `${company.id}__${branch.id}`;
            redMap[key] = { trafikOran, trafikCount, trafikPrim, totalPrim, trafikPayOrani };
          }
        }
      });
    });
    return redMap;
  }, [dateFilteredRecords, branches, companies, quotas, getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  // Kırmızı kotalı şirket+şube'lerdeki sadece trafik POLİÇELERİ (zeyil/iptal hariç)
  const alertRecords = useMemo(() => {
    return dateFilteredRecords.filter(r => {
      // Sadece trafik
      if (getDashboardTypeName(r.policy_type_name) !== 'Trafik') return false;
      // Sadece poliçe (zeyil/iptal hariç)
      if (r.document_type === 'Zeyil') return false;
      // Kırmızı kotalı şirket+şube'de mi?
      const key = `${r.company_id}__${r.branch_id}`;
      if (!redCells[key]) return false;
      // Şube filtresi
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      // Şirket filtresi
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      return true;
    }).sort((a, b) => {
      const da = getRecordDate(a);
      const db = getRecordDate(b);
      if (!da || !db) return 0;
      return db - da;
    });
  }, [dateFilteredRecords, redCells, branchFilter, companyFilter, getDashboardTypeName]);

  const branchMap = {};
  branches.forEach(b => { branchMap[b.id] = b.name; });
  const companyMap = {};
  companies.forEach(c => { companyMap[c.id] = c.name; });

  return (
    <div className="p-3 md:p-4 flex flex-col h-[calc(100vh-52px)] overflow-hidden">
      <div className="flex items-center gap-2 mb-3 shrink-0 flex-wrap bg-card rounded-lg border border-border px-3 py-2">
        <div className="flex items-center gap-1.5 mr-2">
          <AlertTriangle className="w-4 h-4 text-red-500" />
          <span className="text-sm font-bold text-foreground">Kota Uyarıları</span>
          {!loading && <span className="text-xs text-muted-foreground ml-1">({alertRecords.length} poliçe)</span>}
        </div>
        <div className="h-5 w-px bg-border hidden sm:block" />
        <Select value={branchFilter} onValueChange={setBranchFilter}>
          <SelectTrigger className="w-[140px] h-7 text-xs"><SelectValue placeholder="Şube" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Şubeler</SelectItem>
            {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger className="w-[140px] h-7 text-xs"><SelectValue placeholder="Şirket" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Şirketler</SelectItem>
            {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="h-5 w-px bg-border hidden sm:block" />
        <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-[140px] h-7 text-xs" />
        <span className="text-xs text-muted-foreground">—</span>
        <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-[140px] h-7 text-xs" />
      </div>

      <div className="flex-1 min-h-0 rounded-md border border-border bg-card overflow-auto">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
          </div>
        ) : alertRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
            <AlertTriangle className="w-8 h-8 text-muted-foreground/30" />
            <span className="text-sm">Kırmızı kotalı şirketlerde trafik poliçesi bulunamadı</span>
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
    </div>
  );
}