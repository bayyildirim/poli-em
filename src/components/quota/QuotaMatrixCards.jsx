import React, { useMemo, useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

// Adet hesaplama: Poliçeler sayılır, satış zeyilleri düşülür, diğer zeyiller sayılmaz
const isSatisZeyil = (r) => {
  if (r.document_type !== 'Zeyil') return false;
  const zt = String(r.zeyil_type || '').toLocaleLowerCase('tr-TR');
  return zt.includes('satış') || zt.includes('satis');
};
const isPolice = (r) => r.document_type !== 'Zeyil';
const calcTrafikCount = (trafikRecs) => {
  const policeCount = trafikRecs.filter(isPolice).length;
  const satisCount = trafikRecs.filter(isSatisZeyil).length;
  return Math.max(0, policeCount - satisCount);
};

const abbrev = (name) => {
  const s = String(name).trim();
  const parts = s.split(/\s+/);
  if (parts.length === 1) return s.length > 11 ? s.slice(0, 10) + '.' : s;
  const short = parts.slice(0, 2).join(' ');
  return short.length > 14 ? short.slice(0, 13) + '.' : short;
};

function BranchCell({ data, quotaNum, hideNumbers, formatPrim, branchName }) {
  if (!data || (data.trafikCount === 0 && data.totalPrim === 0)) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md bg-muted/20 py-1 min-h-[34px]">
        <span className="text-[9px] font-semibold text-muted-foreground/60 truncate w-full text-center px-0.5">{abbrev(branchName)}</span>
        <span className="text-muted-foreground/30 text-[11px] leading-none">—</span>
      </div>
    );
  }
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  const isOver = hasQuota && data.trafikOran > quotaNum;
  const isSoftOver = isOver && data.isLowShare && data.isLowCount;
  const isHardOver = isOver && !isSoftOver;

  let bg = 'bg-card';
  if (hasQuota && (quotaNum >= 100 || !isOver)) bg = 'bg-emerald-200/70 dark:bg-emerald-500/25';
  else if (isSoftOver) bg = 'bg-amber-100/80 dark:bg-amber-500/25';
  else if (isHardOver) bg = 'bg-rose-200/80 dark:bg-rose-500/30';

  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={`flex flex-col items-center justify-center rounded-md border border-border/40 ${bg} py-1 min-h-[34px] cursor-default`}>
            <span className="text-[9px] font-semibold text-muted-foreground truncate w-full text-center px-0.5">{abbrev(branchName)}</span>
            <div className="flex items-baseline gap-[2px] leading-none">
              <span className="text-[13px] font-bold tabular-nums text-foreground">{hideNumbers ? '••' : data.trafikOran.toFixed(1)}</span>
              <span className="text-[8px] text-muted-foreground tabular-nums">{hideNumbers ? '' : `(${data.trafikCount})`}</span>
            </div>
          </div>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs text-xs bg-popover text-popover-foreground border-border shadow-lg">
          <div className="space-y-0.5 py-0.5">
            <div className="font-bold pb-0.5 text-foreground">{branchName}</div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trafik Oranı:</span><span className="font-bold">%{data.trafikOran.toFixed(1)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trafik Primi:</span><span className="font-bold">{formatPrim(data.trafikPrim)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Toplam Prim:</span><span className="font-bold">{formatPrim(data.totalPrim)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Adet:</span><span className="font-bold">{data.trafikCount}</span></div>
            {hasQuota && <div className="flex justify-between gap-3"><span className="text-muted-foreground">Kota:</span><span className="font-bold">%{quotaNum}</span></div>}
            {isHardOver && <p className="text-red-600 font-medium pt-0.5">⚠ Kota aşıldı</p>}
            {isSoftOver && <p className="text-amber-600 font-medium pt-0.5">⚠ Kota aşıldı — düşük adet & pay</p>}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default function QuotaMatrixCards({
  filteredRecords, displayBranches, displayCompanies, quotas,
  getDashboardTypeName, getPrimTRY, formatPrim, hideNumbers, loading, hideCompanyNames = false,
}) {
  const [minProdThreshold, setMinProdThreshold] = useState('');
  const [minCountThreshold, setMinCountThreshold] = useState('');

  useEffect(() => {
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

  const sortedBranches = useMemo(
    () => [...displayBranches].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')),
    [displayBranches]
  );
  const sortedCompanies = useMemo(
    () => [...displayCompanies].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')),
    [displayCompanies]
  );

  const branchTotals = useMemo(() => {
    const totals = {};
    sortedBranches.forEach(branch => {
      const recs = filteredRecords.filter(r => r.branch_id === branch.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[branch.id] = { totalPrim };
    });
    return totals;
  }, [filteredRecords, sortedBranches, getPrimTRY]);

  const matrix = useMemo(() => {
    const data = {};
    sortedCompanies.forEach(company => {
      data[company.id] = {};
      sortedBranches.forEach(branch => {
        const recs = filteredRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = calcTrafikCount(trafikRecs);
        const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
        const branchTotal = branchTotals[branch.id]?.totalPrim || 0;
        const trafikPayOrani = branchTotal > 0 ? (trafikPrim / branchTotal) * 100 : 0;
        const isLowShare = hasMinThreshold && trafikPayOrani < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;
        data[company.id][branch.id] = { trafikOran, trafikCount, trafikPrim, totalPrim, isLowShare, isLowCount };
      });
    });
    return data;
  }, [filteredRecords, sortedBranches, sortedCompanies, getPrimTRY, getDashboardTypeName, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum, branchTotals]);

  const companyTotals = useMemo(() => {
    const totals = {};
    sortedCompanies.forEach(company => {
      const recs = filteredRecords.filter(r => r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[company.id] = { trafikOran: totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0, trafikCount: calcTrafikCount(trafikRecs) };
    });
    return totals;
  }, [filteredRecords, sortedCompanies, getPrimTRY, getDashboardTypeName]);

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;
  }
  if (sortedBranches.length === 0 || sortedCompanies.length === 0) {
    return <div className="flex items-center justify-center h-full text-xs text-muted-foreground">Gösterilecek veri yok</div>;
  }

  return (
    <div className="p-2 md:p-2.5">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {sortedCompanies.map((company, i) => {
          const ct = companyTotals[company.id] || {};
          const quotaNum = parseFloat(quotas[company.id]);
          const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
          const isOver = hasQuota && ct.trafikOran > quotaNum;
          let ring = 'border-border';
          let oranColor = 'text-foreground';
          if (hasQuota) {
            if (isOver) { ring = 'border-rose-300'; oranColor = 'text-rose-600'; }
            else { ring = 'border-emerald-300'; oranColor = 'text-emerald-600'; }
          }
          return (
            <div key={company.id} className={`rounded-xl border ${ring} bg-card shadow-sm p-2.5 flex flex-col`}>
              <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-border">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <h3 className="text-xs font-bold text-foreground truncate">{hideCompanyNames ? `Şirket ${i + 1}` : company.name}</h3>
                  {hasQuota && <span className="text-[9px] font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full shrink-0">%{quotas[company.id]}</span>}
                </div>
                <div className="flex items-baseline gap-1 shrink-0">
                  <span className={`text-lg font-extrabold tabular-nums ${oranColor}`}>{hideNumbers ? '••' : `%${ct.trafikOran.toFixed(1)}`}</span>
                  {!hideNumbers && <span className="text-[9px] text-muted-foreground tabular-nums">({ct.trafikCount})</span>}
                </div>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-1">
                {sortedBranches.map(branch => {
                  const baseQuotaNum = parseFloat(quotas[company.id]);
                  const extraQuota = typeof branch.extra_quota_percent === 'number' ? branch.extra_quota_percent : 0;
                  const effectiveQuota = !isNaN(baseQuotaNum) && baseQuotaNum > 0 ? baseQuotaNum + extraQuota : NaN;
                  return (
                    <BranchCell
                      key={branch.id}
                      data={matrix[company.id]?.[branch.id]}
                      quotaNum={effectiveQuota}
                      hideNumbers={hideNumbers}
                      formatPrim={formatPrim}
                      branchName={branch.name}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}