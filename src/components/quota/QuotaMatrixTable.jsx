import React, { useMemo, useState } from 'react';
import { Loader2, AlertTriangle, CheckCircle, Gauge } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

function QuotaCell({ trafikOran, trafikCount, trafikPrim, totalPrim, quota, hideNumbers, formatPrim, lowProduction }) {
  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  const isOver = hasQuota && trafikOran > quotaNum;
  const isHardOver = isOver && !lowProduction;
  const isSoftOver = isOver && lowProduction;
  const ratio = hasQuota ? trafikOran / quotaNum : 0;

  if (trafikCount === 0 && totalPrim === 0) {
    return <td className="text-center text-muted-foreground/30 text-[8px]">—</td>;
  }

  let bg = '';
  let textCls = 'text-emerald-700';
  if (!hasQuota) { textCls = 'text-foreground'; }
  else if (isHardOver) { bg = 'bg-red-50'; textCls = 'text-red-700'; }
  else if (isSoftOver) { bg = 'bg-amber-50/60'; textCls = 'text-amber-700'; }
  else if (ratio >= 0.85) { textCls = 'text-amber-600'; }

  return (
    <td className={`text-center ${bg}`}>
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="cursor-default leading-none py-[2px]">
              <span className={`text-[9px] font-semibold tabular-nums ${textCls}`}>
                {hideNumbers ? '••' : trafikOran.toFixed(1)}
              </span>
              <span className="text-[7px] text-muted-foreground ml-0.5 tabular-nums">
                {hideNumbers ? '' : `(${trafikCount})`}
              </span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs text-xs">
            <div className="space-y-0.5 py-0.5">
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Oran:</span><span className="font-bold">%{trafikOran.toFixed(1)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trafik Primi:</span><span className="font-bold">{formatPrim(trafikPrim)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Toplam Prim:</span><span className="font-bold">{formatPrim(totalPrim)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Adet:</span><span className="font-bold">{trafikCount}</span></div>
              {hasQuota && <div className="flex justify-between gap-3"><span className="text-muted-foreground">Kota:</span><span className="font-bold">%{quotaNum}</span></div>}
              {isHardOver && <p className="text-red-600 font-medium pt-0.5">⚠ Kota aşıldı</p>}
              {isSoftOver && <p className="text-amber-600 font-medium pt-0.5">⚠ Kota aşıldı — düşük üretim</p>}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </td>
  );
}

export default function QuotaMatrixTable({
  filteredRecords, displayBranches, displayCompanies, quotas,
  getDashboardTypeName, getPrimTRY, formatPrim, hideNumbers, loading,
}) {
  const [minProdThreshold] = useState(() => { try { return localStorage.getItem('quota_min_production_threshold') || ''; } catch { return ''; } });
  const [minCountThreshold] = useState(() => { try { return localStorage.getItem('quota_min_count_threshold') || ''; } catch { return ''; } });
  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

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
        data[branch.id][company.id] = { trafikOran, trafikCount, trafikPrim, totalPrim, lowProduction: isLowShare || isLowCount };
      });
    });
    return data;
  }, [filteredRecords, displayBranches, displayCompanies, getPrimTRY, getDashboardTypeName, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  const companyTotals = useMemo(() => {
    const totals = {};
    displayCompanies.forEach(company => {
      const recs = filteredRecords.filter(r => r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[company.id] = { trafikOran: totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0, trafikCount: trafikRecs.length };
    });
    return totals;
  }, [filteredRecords, displayCompanies, getPrimTRY, getDashboardTypeName]);

  const branchTotals = useMemo(() => {
    const totals = {};
    displayBranches.forEach(branch => {
      const recs = filteredRecords.filter(r => r.branch_id === branch.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[branch.id] = { trafikOran: totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0, trafikCount: trafikRecs.length };
    });
    return totals;
  }, [filteredRecords, displayBranches, getPrimTRY, getDashboardTypeName]);

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;
  }

  if (displayBranches.length === 0 || displayCompanies.length === 0) {
    return <div className="flex items-center justify-center h-full text-xs text-muted-foreground">Gösterilecek veri yok</div>;
  }

  // Abbreviate company names to fit
  const abbrev = (name) => {
    const s = String(name).trim();
    // Take first word only, max 10 chars
    const parts = s.split(/\s+/);
    if (parts.length === 1) return s.length > 10 ? s.slice(0, 9) + '.' : s;
    // Take first two words
    const short = parts.slice(0, 2).join(' ');
    return short.length > 14 ? short.slice(0, 13) + '.' : short;
  };

  const cellStyle = { padding: '1px 2px', borderRight: '1px solid hsl(var(--border) / 0.3)' };
  const headerCellStyle = { ...cellStyle, borderBottom: '2px solid hsl(var(--border))' };

  return (
    <div className="h-full w-full overflow-auto">
      <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: '90px' }} />
          {displayCompanies.map(c => <col key={c.id} />)}
          <col style={{ width: '55px' }} />
        </colgroup>
        <thead className="sticky top-0 z-[2] bg-card">
          <tr>
            <th style={{ ...headerCellStyle, position: 'sticky', left: 0, zIndex: 3, background: 'hsl(var(--card))' }} className="text-left text-[8px] font-bold text-muted-foreground uppercase">
              Şube
            </th>
            {displayCompanies.map(c => (
              <th key={c.id} style={headerCellStyle} className="text-center text-[7px] font-bold text-muted-foreground uppercase leading-tight">
                <div className="truncate" title={c.name}>{abbrev(c.name)}</div>
                {quotas[c.id] && <div className="text-[7px] font-normal text-blue-500">%{quotas[c.id]}</div>}
              </th>
            ))}
            <th style={{ ...headerCellStyle, background: 'hsl(var(--primary) / 0.05)' }} className="text-center text-[8px] font-bold text-primary uppercase">
              Top.
            </th>
          </tr>
        </thead>
        <tbody>
          {displayBranches.map((branch, i) => {
            const bt = branchTotals[branch.id] || {};
            const rowBg = i % 2 === 0 ? '' : 'bg-muted/15';
            return (
              <tr key={branch.id} className={`${rowBg} hover:bg-muted/30`}>
                <td style={{ ...cellStyle, position: 'sticky', left: 0, zIndex: 1, background: i % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.15)' }} className="text-[9px] font-bold text-foreground truncate whitespace-nowrap">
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
                <td style={{ ...cellStyle, background: 'hsl(var(--primary) / 0.05)' }} className="text-center">
                  <div className="leading-none py-[2px]">
                    <span className="text-[9px] font-bold tabular-nums text-primary">{hideNumbers ? '••' : (bt.trafikOran || 0).toFixed(1)}</span>
                    <span className="text-[7px] text-muted-foreground ml-0.5 tabular-nums">{hideNumbers ? '' : `(${bt.trafikCount || 0})`}</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="sticky bottom-0 z-[2] bg-muted/40">
          <tr className="border-t-2 border-border">
            <td style={{ ...cellStyle, position: 'sticky', left: 0, zIndex: 3, background: 'hsl(var(--muted) / 0.4)' }} className="text-[9px] font-bold text-foreground">TOPLAM</td>
            {displayCompanies.map(company => {
              const ct = companyTotals[company.id] || {};
              return (
                <td key={company.id} style={cellStyle} className="text-center">
                  <div className="leading-none py-[2px]">
                    <span className="text-[9px] font-bold tabular-nums text-foreground">{hideNumbers ? '••' : (ct.trafikOran || 0).toFixed(1)}</span>
                    <span className="text-[7px] text-muted-foreground ml-0.5 tabular-nums">{hideNumbers ? '' : `(${ct.trafikCount || 0})`}</span>
                  </div>
                </td>
              );
            })}
            <td style={{ ...cellStyle, background: 'hsl(var(--primary) / 0.05)' }}></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}