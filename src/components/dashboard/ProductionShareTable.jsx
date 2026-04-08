import React, { useMemo, useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { ChevronDown, ChevronRight, Loader2, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import QuotaIndicator, { QuotaSummaryBadge } from './QuotaIndicator';

const ShareBar = ({ share, color = 'primary' }) => {
  const absPct = Math.min(Math.abs(share), 100);
  const isNegative = share < 0;
  const colorMap = {
    primary: 'from-blue-500 to-blue-600',
    sky: 'from-sky-400 to-cyan-500',
    slate: 'from-slate-400 to-slate-500',
  };
  const negativeColor = 'from-red-400 to-red-500';
  return (
    <div className="flex items-center gap-1 min-w-[40px]">
      <div className="flex-1 h-1.5 rounded-full bg-muted/60 overflow-hidden">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${isNegative ? negativeColor : colorMap[color]} transition-all duration-500`}
          style={{ width: `${absPct}%` }}
        />
      </div>
    </div>
  );
};

const ShareBadge = ({ share }) => {
  const val = share;
  let cls = 'text-red-600';
  if (val < 0) cls = 'text-red-600';
  else if (val >= 80) cls = 'text-emerald-600';
  else if (val >= 50) cls = 'text-blue-600';
  else if (val >= 25) cls = 'text-amber-600';
  return (
    <span className={`font-bold tabular-nums ${cls}`}>
      %{val.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
    </span>
  );
};

export default function ProductionShareTable({
  records,
  branches,
  companies,
  loading,
  getDashboardTypeName,
  getPrimTRY,
  formatPrim,
  hideNumbers,
  getRecordDate,
  trafficQuotas = {},
  fixedMainType,
}) {
  const resolveRecordDate = getRecordDate || ((record) => {
    const data = record?.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const date = new Date(dateStr);
    return Number.isNaN(date.getTime()) ? null : date;
  });
  const mask = (val) => hideNumbers ? '•••••' : val;
  const formatMainTypeLabel = (value = '') => String(value).toLocaleUpperCase('tr-TR');
  const [basis, setBasis] = useState('type');
  const [branchFilter, setBranchFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [mainTypeFilter, setMainTypeFilter] = useState(fixedMainType || 'all');
  const [startDate, setStartDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-01-01`;
  });
  const [endDate, setEndDate] = useState(() => {
    const now = new Date();
    return now.toISOString().slice(0, 10);
  });
  const [expandedTypes, setExpandedTypes] = useState({});
  const [expandedBranches, setExpandedBranches] = useState({});
  const [minProdThreshold, setMinProdThreshold] = useState('');
  const [minCountThreshold, setMinCountThreshold] = useState('');
  const thresholdTimerRef = useRef(null);
  const countTimerRef = useRef(null);

  useEffect(() => {
    base44.entities.AppSettings.filter({ key: 'quota_min_production_threshold' }).then(res => {
      if (res.length > 0) setMinProdThreshold(res[0].value || '');
    }).catch(() => {});
    base44.entities.AppSettings.filter({ key: 'quota_min_count_threshold' }).then(res => {
      if (res.length > 0) setMinCountThreshold(res[0].value || '');
    }).catch(() => {});
  }, []);

  const saveSettingToDB = async (key, value) => {
    const existing = await base44.entities.AppSettings.filter({ key });
    if (existing.length > 0) {
      await base44.entities.AppSettings.update(existing[0].id, { value });
    } else {
      await base44.entities.AppSettings.create({ key, value });
    }
  };

  const handleThresholdChange = (value) => {
    const cleaned = value.replace(/[^0-9.,]/g, '');
    setMinProdThreshold(cleaned);
    clearTimeout(thresholdTimerRef.current);
    thresholdTimerRef.current = setTimeout(() => {
      saveSettingToDB('quota_min_production_threshold', cleaned);
      toast.success(`Min Trafik: %${cleaned || '—'} kaydedildi`);
    }, 800);
  };
  const handleCountThresholdChange = (value) => {
    const cleaned = value.replace(/[^0-9]/g, '');
    setMinCountThreshold(cleaned);
    clearTimeout(countTimerRef.current);
    countTimerRef.current = setTimeout(() => {
      saveSettingToDB('quota_min_count_threshold', cleaned);
      toast.success(`Min Adet: ${cleaned || '—'} kaydedildi`);
    }, 800);
  };
  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  const hasFilter = branchFilter !== 'all' || companyFilter !== 'all' || mainTypeFilter !== 'all' || startDate !== '' || endDate !== '';
  const isTypeExpanded = (key) => hasFilter || !!expandedTypes[key];
  const isBranchExpanded = (key) => hasFilter || !!expandedBranches[key];

  const branchLabel = useMemo(() => {
    if (branchFilter === 'all') return 'Tüm Şubeler';
    return branches.find((b) => b.id === branchFilter)?.name || 'Tüm Şubeler';
  }, [branches, branchFilter]);

  const companyLabel = useMemo(() => {
    if (companyFilter === 'all') return 'Tüm Şirketler';
    return companies.find((c) => c.id === companyFilter)?.name || 'Tüm Şirketler';
  }, [companies, companyFilter]);

  const mainTypeOptions = useMemo(() => {
    const typeMap = new Map();
    records.forEach((r) => {
      const t = getDashboardTypeName(r.policy_type_name);
      if (t) typeMap.set(t, t);
    });
    return Array.from(typeMap.values()).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [records, getDashboardTypeName]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      if (mainTypeFilter !== 'all' && getDashboardTypeName(r.policy_type_name) !== mainTypeFilter) return false;

      const recordDate = resolveRecordDate(r);
      if (startDate) {
        if (!recordDate) return false;
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (recordDate < start) return false;
      }
      if (endDate) {
        if (!recordDate) return false;
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (recordDate > end) return false;
      }

      return true;
    });
  }, [records, branchFilter, companyFilter, mainTypeFilter, startDate, endDate, getDashboardTypeName, resolveRecordDate]);

  const totalPrim = useMemo(() => {
    return filteredRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);
  }, [filteredRecords, getPrimTRY]);

  // Base total: branch + company filters applied but WITHOUT type filter — for type share calculation
  const baseTotalPrim = useMemo(() => {
    return records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;

      const recordDate = resolveRecordDate(r);
      if (startDate) {
        if (!recordDate) return false;
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (recordDate < start) return false;
      }
      if (endDate) {
        if (!recordDate) return false;
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (recordDate > end) return false;
      }

      return true;
    }).reduce((sum, r) => sum + getPrimTRY(r), 0);
  }, [records, branchFilter, companyFilter, startDate, endDate, getPrimTRY, resolveRecordDate]);

  // Build three-level data: Type → Branch → Company
  const typeRows = useMemo(() => {
    // type → branch → company
    const typeMap = {};

    filteredRecords.forEach((r) => {
      const typeName = getDashboardTypeName(r.policy_type_name);
      if (!typeName) return;
      const prim = getPrimTRY(r);
      const branchId = r.branch_id || 'unknown';
      const branchName = r.branch_name || 'Tanımsız Şube';
      const companyId = r.company_id || 'unknown';
      const companyName = r.company_name || 'Tanımsız Şirket';

      if (!typeMap[typeName]) {
        typeMap[typeName] = { label: typeName, count: 0, prim: 0, branches: {} };
      }
      typeMap[typeName].count += 1;
      typeMap[typeName].prim += prim;

      if (!typeMap[typeName].branches[branchId]) {
        typeMap[typeName].branches[branchId] = { id: branchId, label: branchName, count: 0, prim: 0, companies: {} };
      }
      typeMap[typeName].branches[branchId].count += 1;
      typeMap[typeName].branches[branchId].prim += prim;

      if (!typeMap[typeName].branches[branchId].companies[companyId]) {
        typeMap[typeName].branches[branchId].companies[companyId] = { id: companyId, label: companyName, count: 0, prim: 0 };
      }
      typeMap[typeName].branches[branchId].companies[companyId].count += 1;
      typeMap[typeName].branches[branchId].companies[companyId].prim += prim;
    });

    // Compute company totals per branch (across ALL types, ignoring mainTypeFilter)
    // "KORU SİGORTA MERKEZ'de toplam 100K üretmiş, bunun %70'i Trafik" mantığı
    const companyBranchTotals = {};
    records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;

      const recordDate = resolveRecordDate(r);
      if (startDate) {
        if (!recordDate) return false;
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (recordDate < start) return false;
      }
      if (endDate) {
        if (!recordDate) return false;
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (recordDate > end) return false;
      }
      return true;
    }).forEach((r) => {
      const companyId = r.company_id || 'unknown';
      const branchId = r.branch_id || 'unknown';
      const key = `${companyId}__${branchId}`;
      if (!companyBranchTotals[key]) companyBranchTotals[key] = 0;
      companyBranchTotals[key] += getPrimTRY(r);
    });

    // Compute branch totals (across all types, respecting branch+company filters only) for branch share
    const branchTotals = {};
    records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;

      const recordDate = resolveRecordDate(r);
      if (startDate) {
        if (!recordDate) return false;
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (recordDate < start) return false;
      }
      if (endDate) {
        if (!recordDate) return false;
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (recordDate > end) return false;
      }

      return true;
    }).forEach((r) => {
      const branchId = r.branch_id || 'unknown';
      if (!branchTotals[branchId]) branchTotals[branchId] = 0;
      branchTotals[branchId] += getPrimTRY(r);
    });

    const rows = Object.values(typeMap)
      .map((type) => {
        const branchRows = Object.values(type.branches)
          .map((branch) => {
            const companyRows = Object.values(branch.companies)
              .map((company) => {
                const companyTotalInBranch = companyBranchTotals[`${company.id}__${branch.id}`] || 0;
                return {
                  ...company,
                  totalPrim: companyTotalInBranch,
                  share: companyTotalInBranch !== 0 ? (company.prim / companyTotalInBranch) * 100 : 0,
                };
              })
              .filter((c) => c.count > 0)
              .sort((a, b) => b.share - a.share);

            const typePrim = type.prim;
            return {
              ...branch,
              totalPrim: branchTotals[branch.id] || 0,
              share: typePrim !== 0 ? (branch.prim / typePrim) * 100 : 0,
              companies: companyRows,
            };
          })
          .filter((b) => b.count > 0)
          .sort((a, b) => b.share - a.share);

        return {
          ...type,
          share: baseTotalPrim !== 0 ? (type.prim / baseTotalPrim) * 100 : 0,
          branches: branchRows,
        };
      })
      .sort((a, b) => b.share - a.share);

    return { rows, branchTotals };
  }, [filteredRecords, records, getDashboardTypeName, getPrimTRY, baseTotalPrim, branchFilter, companyFilter, startDate, endDate, resolveRecordDate]);

  // Compute per-company traffic ratio for quota checks
  const companyTrafficInfo = useMemo(() => {
    if (!trafficQuotas || Object.keys(trafficQuotas).length === 0) return {};
    const baseRecords = records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;

      const recordDate = resolveRecordDate(r);
      if (startDate) {
        if (!recordDate) return false;
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (recordDate < start) return false;
      }
      if (endDate) {
        if (!recordDate) return false;
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (recordDate > end) return false;
      }
      return true;
    });
    const grandTotal = baseRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);
    const info = {};
    companies.forEach(c => {
      const companyRecs = baseRecords.filter(r => r.company_id === c.id);
      const totalPrim = companyRecs.reduce((sum, r) => sum + getPrimTRY(r), 0);
      const trafikPrim = companyRecs
        .filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik')
        .reduce((sum, r) => sum + getPrimTRY(r), 0);
      const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;
      const productionShare = grandTotal !== 0 ? (totalPrim / grandTotal) * 100 : 0;
      const quotaVal = parseFloat(trafficQuotas[c.id]);
      const hasQuota = !isNaN(quotaVal) && quotaVal > 0;
      info[c.id] = {
        trafikOran,
        quota: hasQuota ? quotaVal : null,
        isOverQuota: hasQuota && trafikOran > quotaVal,
        lowProduction: false,
      };
    });
    return info;
  }, [records, companies, trafficQuotas, getPrimTRY, getDashboardTypeName, branchFilter, companyFilter, startDate, endDate, resolveRecordDate, hasMinThreshold, minThresholdNum]);

  const toggleType = (key) => setExpandedTypes((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleBranch = (key) => setExpandedBranches((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between sticky top-0 z-10 bg-card border-b border-border">
        <div className="space-y-3">
          <CardTitle className="text-base font-semibold">Toplam Üretim Payı Tablosu</CardTitle>

        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6 md:w-auto">
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="Şube seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şubeler</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Şirket seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {!fixedMainType && (
            <Select value={mainTypeFilter} onValueChange={setMainTypeFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Ana tür seç" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">TÜM ANA TÜRLER</SelectItem>
                {mainTypeOptions.map((t) => (
                  <SelectItem key={t} value={t}>{formatMainTypeLabel(t)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full sm:w-[160px]"
          />

          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full sm:w-[160px]"
          />
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Min Trafik:</span>
            <div className="relative">
              <Input
                type="text"
                inputMode="decimal"
                value={minProdThreshold}
                onChange={(e) => handleThresholdChange(e.target.value)}
                placeholder="—"
                className="w-16 h-9 text-center text-xs font-semibold tabular-nums"
              />
              {minProdThreshold !== '' && <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground pointer-events-none">%</span>}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Min Adet:</span>
            <Input
              type="text"
              inputMode="numeric"
              value={minCountThreshold}
              onChange={(e) => handleCountThresholdChange(e.target.value)}
              placeholder="—"
              className="w-16 h-9 text-center text-xs font-semibold tabular-nums"
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th className="py-2 px-3 text-left text-sm font-bold text-muted-foreground uppercase tracking-wider">Tür / Şube / Şirket</th>
                <th className="py-2 px-2 text-center text-sm font-bold text-muted-foreground uppercase tracking-wider w-28">Kota</th>
                <th className="py-2 px-2 text-right text-sm font-bold text-muted-foreground uppercase tracking-wider w-14">Adet</th>
                <th className="py-2 px-2 text-right text-sm font-bold text-muted-foreground uppercase tracking-wider">Brüt Prim</th>
                <th className="py-2 px-2 text-right text-sm font-bold text-muted-foreground uppercase tracking-wider">Toplam Üretim</th>
                <th className="py-2 px-2 text-right text-sm font-bold text-muted-foreground uppercase tracking-wider w-14">Pay</th>
                <th className="py-2 px-2 w-14"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center">
                   <Loader2 className="mx-auto h-7 w-7 animate-spin text-primary" />
                  </td>
                </tr>
              ) : typeRows.rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-muted-foreground">Gösterilecek üretim verisi yok</td>
                </tr>
              ) : (
                typeRows.rows.map((type, typeIdx) => (
                  <React.Fragment key={type.label}>
                    {/* Level 1: Type — bold row with left accent */}
                    <tr className="group border-b-2 border-border/60 hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => toggleType(type.label)}>
                      <td className="py-1.5 px-3 border-l-4 border-l-blue-500">
                        <div className="flex items-center gap-2">
                          <div className="flex items-center justify-center w-5 h-5 rounded bg-blue-50 text-blue-600">
                            {isTypeExpanded(type.label) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </div>
                          <span className="font-bold text-foreground text-base">{type.label.toLocaleUpperCase('tr-TR')}</span>
                          <span className="text-base text-muted-foreground">({type.count})</span>
                          {type.label === 'Trafik' && <QuotaSummaryBadge companyTrafficInfo={companyTrafficInfo} />}
                        </div>
                      </td>
                      <td className="py-1.5 px-2"></td>
                      <td className="py-1.5 px-2 text-right font-bold tabular-nums text-base">{mask(String(type.count))}</td>
                      <td className="py-1.5 px-2 text-right font-bold tabular-nums text-base">{mask(formatPrim(type.prim))}</td>
                      <td className="py-1.5 px-2 text-right font-bold tabular-nums text-base text-muted-foreground">{mask(formatPrim(baseTotalPrim))}</td>
                      <td className="py-1.5 px-2 text-right text-base">{hideNumbers ? <span className="font-bold">•••••</span> : <ShareBadge share={type.share} />}</td>
                      <td className="py-1.5 px-2"><ShareBar share={type.share} color="primary" /></td>
                    </tr>

                    {/* Level 2: Branches under type */}
                    {isTypeExpanded(type.label) && type.branches.map((branch) => {
                      const branchKey = `${type.label}__${branch.id}`;
                      return (
                        <React.Fragment key={branchKey}>
                          <tr className="group hover:bg-sky-50/40 transition-colors cursor-pointer" onClick={() => toggleBranch(branchKey)}>
                           <td className="py-1 px-3 pl-6 border-l-4 border-l-sky-400">
                             <div className="flex items-center gap-1.5 pl-3">
                               <div className="flex items-center justify-center w-4 h-4 rounded bg-sky-50 text-sky-600">
                                 {isBranchExpanded(branchKey) ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                               </div>
                               <span className="text-base font-semibold text-sky-700">{branch.label.toLocaleUpperCase('tr-TR')}</span>
                               <span className="text-base text-muted-foreground">({branch.count})</span>
                               {branch.totalPrim > 0 && (
                                 <span className="ml-1 text-[11px] font-semibold text-sky-500 tabular-nums">
                                   Trafik: %{(branch.prim / branch.totalPrim * 100).toFixed(1)}
                                 </span>
                               )}
                             </div>
                           </td>
                           <td className="py-1 px-2"></td>
                           <td className="py-1 px-2 text-right font-bold tabular-nums text-base">{mask(String(branch.count))}</td>
                           <td className="py-1 px-2 text-right font-bold tabular-nums text-base">{mask(formatPrim(branch.prim))}</td>
                           <td className="py-1 px-2 text-right font-bold tabular-nums text-base text-muted-foreground">{mask(formatPrim(branch.totalPrim))}</td>
                           <td className="py-1 px-2 text-right text-base">{hideNumbers ? <span className="font-bold">•••••</span> : <ShareBadge share={branch.share} />}</td>
                           <td className="py-1 px-2"><ShareBar share={branch.share} color="sky" /></td>
                          </tr>

                          {/* Level 3: Companies under branch */}
                          {isBranchExpanded(branchKey) && branch.companies.map((company, cIdx) => {
                            const cInfo = companyTrafficInfo[company.id];
                            const isTrafikType = type.label === 'Trafik';
                            const quotaVal = cInfo?.quota;
                            // Kota aşımı: şirketin trafik primi / şirketin kendi toplam üretimi (company.share)
                            const isOverQuota = isTrafikType && quotaVal != null && company.share > quotaVal;
                            // Düşük üretim eşiği: şirketin trafik primi / şubenin toplam üretimi < min eşik
                            const branchTotal = branch.totalPrim || 0;
                            const trafikShareInBranch = branchTotal > 0 ? (company.prim / branchTotal) * 100 : 0;
                            const isLowShare = hasMinThreshold && trafikShareInBranch < minThresholdNum;
                            const isLowCount = hasMinCount && company.count < minCountNum;
                            const isLowProd = isTrafikType && (isLowShare || isLowCount);
                            const isHardOver = isOverQuota && !isLowProd;
                            const isSoftOver = isOverQuota && isLowProd;
                            const rowBg = isHardOver ? 'bg-red-50/40 hover:bg-red-50/70' : isSoftOver ? 'bg-amber-50/40 hover:bg-amber-50/60' : 'hover:bg-slate-50/60';
                            const nameColor = isHardOver ? 'font-semibold text-red-700' : isSoftOver ? 'font-semibold text-amber-700' : 'text-foreground/70';
                            return (
                            <tr key={`${branchKey}__${company.id}`} className={`group transition-colors ${rowBg}`}>
                             <td className="py-1.5 px-3 pl-6 border-l-4 border-l-slate-200">
                               <div className="flex items-center gap-1.5 pl-7">
                                 <div className="w-1 h-1 rounded-full bg-slate-300 shrink-0"></div>
                                 <span className={`text-base ${nameColor}`}>{company.label.toLocaleUpperCase('tr-TR')}</span>
                                 {type.label === 'Trafik' && branch.totalPrim > 0 && (
                                   <span className="ml-1 text-[11px] font-semibold text-slate-400 tabular-nums">
                                     %{(company.prim / branch.totalPrim * 100).toFixed(1)}
                                   </span>
                                 )}
                               </div>
                             </td>
                             <td className="py-1.5 px-2">
                               <div className="flex justify-end">
                                 {isTrafikType && quotaVal != null && (
                                   <QuotaIndicator
                                     trafikOran={company.share}
                                     quota={quotaVal}
                                     companyName={company.label}
                                     count={company.count}
                                     lowProduction={isLowProd}
                                   />
                                 )}
                               </div>
                             </td>
                             <td className="py-1.5 px-2 text-right text-base tabular-nums font-semibold text-muted-foreground">{mask(String(company.count))}</td>
                             <td className="py-1.5 px-2 text-right text-base tabular-nums font-semibold text-muted-foreground">{mask(formatPrim(company.prim))}</td>
                             <td className="py-1.5 px-2 text-right text-base tabular-nums font-semibold text-muted-foreground">{mask(formatPrim(company.totalPrim))}</td>
                             <td className="py-1.5 px-2 text-right text-base">{hideNumbers ? <span className="font-bold">•••••</span> : <ShareBadge share={company.share} />}</td>
                             <td className="py-1.5 px-2"><ShareBar share={company.share} color="slate" /></td>
                            </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                ))
              )}
            </tbody>
            {!loading && typeRows.rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/30">
                  <td className="py-2 px-3 border-l-4 border-l-transparent">
                    <div className="flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5 text-primary" />
                      <span className="font-bold text-base">Genel Toplam</span>
                    </div>
                  </td>
                  <td className="py-2 px-2"></td>
                  <td className="py-2 px-2 text-right font-bold text-base tabular-nums">{mask(String(filteredRecords.length))}</td>
                  <td className="py-2 px-2 text-right font-bold text-base tabular-nums text-primary">{mask(formatPrim(totalPrim))}</td>
                  <td className="py-2 px-2 text-right font-bold text-base tabular-nums text-muted-foreground">{mask(formatPrim(baseTotalPrim))}</td>
                  <td className="py-2 px-2 text-right font-bold text-base text-primary">{mask('%100,0')}</td>
                  <td className="py-2 px-2 w-14"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </CardContent>
    </Card>
  );
}