import React, { useMemo, useState, useEffect } from 'react';
import { Loader2, AlertTriangle, CheckCircle, Gauge } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

function QuotaCell({ trafikOran, trafikCount, trafikPrim, totalPrim, quota, hideNumbers, formatPrim, lowProduction }) {
  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  const isOver = hasQuota && trafikOran > quotaNum;
  const isHardOver = isOver && !lowProduction;
  const isSoftOver = isOver && lowProduction;
  const ratio = hasQuota ? trafikOran / quotaNum : 0;

  let bg = 'bg-emerald-50/50';
  let textCls = 'text-emerald-700';
  let Icon = CheckCircle;
  let iconCls = 'text-emerald-500';

  if (!hasQuota) {
    bg = 'bg-muted/20';
    textCls = 'text-muted-foreground';
    Icon = null;
    iconCls = '';
  } else if (isHardOver) {
    bg = 'bg-red-50';
    textCls = 'text-red-700';
    Icon = AlertTriangle;
    iconCls = 'text-red-500';
  } else if (isSoftOver) {
    bg = 'bg-amber-50';
    textCls = 'text-amber-700';
    Icon = Gauge;
    iconCls = 'text-amber-500';
  } else if (ratio >= 0.85) {
    bg = 'bg-amber-50/50';
    textCls = 'text-amber-600';
    Icon = Gauge;
    iconCls = 'text-amber-500';
  }

  if (trafikCount === 0 && totalPrim === 0) {
    return <td className="py-1 px-0.5 text-center text-[10px] text-muted-foreground/40">—</td>;
  }

  return (
    <td className={`py-1 px-0.5 ${bg}`}>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex flex-col items-center cursor-default gap-0">
              <div className="flex items-center gap-0.5">
                {Icon && <Icon className={`w-2.5 h-2.5 ${iconCls} shrink-0`} />}
                <span className={`text-[10px] font-bold tabular-nums leading-tight ${textCls}`}>
                  {hideNumbers ? '•••' : `%${trafikOran.toFixed(1)}`}
                </span>
              </div>
              <span className="text-[9px] text-muted-foreground tabular-nums leading-tight">
                {hideNumbers ? '•••' : `${trafikCount} adet`}
              </span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs">
            <div className="space-y-1 py-0.5 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Trafik Oranı:</span>
                <span className={`font-bold ${textCls}`}>%{trafikOran.toFixed(1)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Trafik Primi:</span>
                <span className="font-bold">{formatPrim(trafikPrim)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Toplam Prim:</span>
                <span className="font-bold">{formatPrim(totalPrim)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Trafik Adet:</span>
                <span className="font-bold">{trafikCount}</span>
              </div>
              {hasQuota && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Kota:</span>
                  <span className="font-bold">%{quotaNum}</span>
                </div>
              )}
              {isHardOver && <p className="text-red-600 font-medium">⚠ Kota aşıldı</p>}
              {isSoftOver && <p className="text-amber-600 font-medium">⚠ Kota aşıldı — izinli</p>}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </td>
  );
}

export default function QuotaMatrixTable({
  filteredRecords,
  displayBranches,
  displayCompanies,
  quotas,
  getDashboardTypeName,
  getPrimTRY,
  formatPrim,
  hideNumbers,
  loading,
}) {
  const [minProdThreshold] = useState(() => {
    try { return localStorage.getItem('quota_min_production_threshold') || ''; } catch { return ''; }
  });
  const [minCountThreshold] = useState(() => {
    try { return localStorage.getItem('quota_min_count_threshold') || ''; } catch { return ''; }
  });
  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  // Build matrix: branch → company → { trafikOran, trafikCount, trafikPrim, totalPrim, lowProduction }
  const matrix = useMemo(() => {
    const data = {};

    displayBranches.forEach(branch => {
      data[branch.id] = {};
      displayCompanies.forEach(company => {
        const recs = filteredRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = trafikRecs.length;
        const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;

        const isLowShare = hasMinThreshold && trafikOran < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;
        const lowProduction = isLowShare || isLowCount;

        data[branch.id][company.id] = { trafikOran, trafikCount, trafikPrim, totalPrim, lowProduction };
      });
    });

    return data;
  }, [filteredRecords, displayBranches, displayCompanies, getPrimTRY, getDashboardTypeName, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  // Company totals (footer)
  const companyTotals = useMemo(() => {
    const totals = {};
    displayCompanies.forEach(company => {
      const recs = filteredRecords.filter(r => r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikCount = trafikRecs.length;
      const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;
      totals[company.id] = { trafikOran, trafikCount, trafikPrim, totalPrim };
    });
    return totals;
  }, [filteredRecords, displayCompanies, getPrimTRY, getDashboardTypeName]);

  // Branch totals (row end)
  const branchTotals = useMemo(() => {
    const totals = {};
    displayBranches.forEach(branch => {
      const recs = filteredRecords.filter(r => r.branch_id === branch.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikCount = trafikRecs.length;
      const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;
      totals[branch.id] = { trafikOran, trafikCount, trafikPrim, totalPrim };
    });
    return totals;
  }, [filteredRecords, displayBranches, getPrimTRY, getDashboardTypeName]);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (displayBranches.length === 0 || displayCompanies.length === 0) {
    return <div className="py-12 text-center text-sm text-muted-foreground">Gösterilecek veri yok</div>;
  }

  return (
    <div className="overflow-auto h-full">
      <table className="w-full text-[10px] border-collapse">
        <thead>
          <tr className="border-b-2 border-border">
            <th className="py-1.5 px-2 text-left text-[10px] font-bold text-muted-foreground uppercase tracking-wider sticky left-0 bg-card z-[5] whitespace-nowrap" style={{ width: '120px', minWidth: '120px' }}>
              Şube
            </th>
            {displayCompanies.map(c => (
              <th key={c.id} className="py-1.5 px-0.5 text-center text-[9px] font-bold text-muted-foreground uppercase tracking-wider overflow-hidden whitespace-nowrap">
                <div className="leading-tight truncate max-w-[60px] mx-auto">{c.name}</div>
                {quotas[c.id] && <div className="text-[8px] font-normal text-blue-500 mt-0.5">%{quotas[c.id]}</div>}
              </th>
            ))}
            <th className="py-1.5 px-1 text-center text-[10px] font-bold text-primary uppercase tracking-wider bg-primary/5 whitespace-nowrap" style={{ width: '70px', minWidth: '70px' }}>
              TOPLAM
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/30">
          {displayBranches.map(branch => {
            const bt = branchTotals[branch.id] || {};
            return (
              <tr key={branch.id} className="hover:bg-muted/20 transition-colors">
                <td className="py-1 px-2 font-bold text-[11px] text-foreground sticky left-0 bg-card z-[5] border-r border-border/40 truncate whitespace-nowrap" style={{ width: '120px', minWidth: '120px' }}>
                  {branch.name}
                </td>
                {displayCompanies.map(company => {
                  const cell = matrix[branch.id]?.[company.id] || { trafikOran: 0, trafikCount: 0, trafikPrim: 0, totalPrim: 0, lowProduction: false };
                  return (
                    <QuotaCell
                      key={company.id}
                      trafikOran={cell.trafikOran}
                      trafikCount={cell.trafikCount}
                      trafikPrim={cell.trafikPrim}
                      totalPrim={cell.totalPrim}
                      quota={quotas[company.id] || ''}
                      hideNumbers={hideNumbers}
                      formatPrim={formatPrim}
                      lowProduction={cell.lowProduction}
                    />
                  );
                })}
                <td className="py-1 px-1 bg-primary/5 text-center" style={{ width: '70px', minWidth: '70px' }}>
                  <div className="flex flex-col items-center gap-0">
                    <span className="text-[10px] font-bold tabular-nums text-primary leading-tight">
                      {hideNumbers ? '•••' : `%${(bt.trafikOran || 0).toFixed(1)}`}
                    </span>
                    <span className="text-[9px] text-muted-foreground tabular-nums leading-tight">
                      {hideNumbers ? '•••' : `${bt.trafikCount || 0} adet`}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border bg-muted/30">
            <td className="py-1 px-2 font-bold text-[11px] text-foreground sticky left-0 bg-muted/30 z-[5]" style={{ width: '120px', minWidth: '120px' }}>TOPLAM</td>
            {displayCompanies.map(company => {
              const ct = companyTotals[company.id] || {};
              return (
                <td key={company.id} className="py-1 px-0.5 text-center">
                  <div className="flex flex-col items-center gap-0">
                    <span className="text-[10px] font-bold tabular-nums text-foreground leading-tight">
                      {hideNumbers ? '•••' : `%${(ct.trafikOran || 0).toFixed(1)}`}
                    </span>
                    <span className="text-[9px] text-muted-foreground tabular-nums leading-tight">
                      {hideNumbers ? '•••' : `${ct.trafikCount || 0} adet`}
                    </span>
                  </div>
                </td>
              );
            })}
            <td className="py-1 px-1 bg-primary/5"></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}