import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';

function QuotaCell({ trafikOran, trafikCount, trafikPrim, totalPrim, quota, hideNumbers, formatPrim, lowProduction, cellStyle }) {
  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  const isOver = hasQuota && trafikOran > quotaNum;
  const isHardOver = isOver && !lowProduction;
  const isSoftOver = isOver && lowProduction;
  const ratio = hasQuota ? trafikOran / quotaNum : 0;

  if (trafikCount === 0 && totalPrim === 0) {
    return <td style={cellStyle} className="text-center text-muted-foreground/30 text-[10px]">—</td>;
  }

  let bg = '';
  let textCls = 'text-emerald-700';
  if (!hasQuota) { textCls = 'text-foreground'; }
  else if (isHardOver) { bg = 'bg-red-50'; textCls = 'text-red-700'; }
  else if (isSoftOver) { bg = 'bg-amber-50/60'; textCls = 'text-amber-700'; }
  else if (ratio >= 0.85) { textCls = 'text-amber-600'; }

  return (
    <td style={cellStyle} className={`text-center ${bg}`}>
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="cursor-default leading-normal py-[3px] flex items-baseline justify-end pr-1">
              <span className={`text-[11px] font-semibold tabular-nums ${textCls}`}>
                {hideNumbers ? '••' : trafikOran.toFixed(1)}
              </span>
              <span className="text-[8px] text-muted-foreground tabular-nums ml-[2px]">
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
  branches, companies, branchFilter, setBranchFilter, companyFilter, setCompanyFilter,
  startDate, setStartDate, endDate, setEndDate,
}) {
  const [minProdThreshold] = useState(() => { try { return localStorage.getItem('quota_min_production_threshold') || ''; } catch { return ''; } });
  const [minCountThreshold] = useState(() => { try { return localStorage.getItem('quota_min_count_threshold') || ''; } catch { return ''; } });
  const minThresholdNum = parseFloat(minProdThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  // matrix[company.id][branch.id] — companies are rows, branches are columns
  const matrix = useMemo(() => {
    const data = {};
    displayCompanies.forEach(company => {
      data[company.id] = {};
      displayBranches.forEach(branch => {
        const recs = filteredRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = trafikRecs.length;
        const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;
        const isLowShare = hasMinThreshold && trafikOran < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;
        data[company.id][branch.id] = { trafikOran, trafikCount, trafikPrim, totalPrim, lowProduction: isLowShare || isLowCount };
      });
    });
    return data;
  }, [filteredRecords, displayBranches, displayCompanies, getPrimTRY, getDashboardTypeName, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  // Branch totals (column totals)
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

  // Company totals (row totals)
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

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;
  }

  if (displayBranches.length === 0 || displayCompanies.length === 0) {
    return <div className="flex items-center justify-center h-full text-xs text-muted-foreground">Gösterilecek veri yok</div>;
  }

  const abbrev = (name) => {
    const s = String(name).trim();
    const parts = s.split(/\s+/);
    if (parts.length === 1) return s.length > 10 ? s.slice(0, 9) + '.' : s;
    const short = parts.slice(0, 2).join(' ');
    return short.length > 14 ? short.slice(0, 13) + '.' : short;
  };

  const cellStyle = { padding: '4px 4px', borderRight: '1px solid hsl(var(--border))', borderBottom: '1px solid hsl(var(--border) / 0.5)' };
  const headerCellStyle = { ...cellStyle, padding: '6px 4px', borderBottom: '2px solid hsl(var(--border))' };

  return (
    <div className="h-full w-full overflow-auto">
      <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: '100px' }} />
          <col style={{ width: '200px' }} />
          {displayBranches.map(b => <col key={b.id} />)}
        </colgroup>
        <thead className="sticky top-0 z-[2] bg-card">
          <tr>
            <th style={{ ...headerCellStyle, position: 'sticky', left: 0, zIndex: 3, background: 'hsl(var(--card))' }} className="text-left text-[10px] font-bold text-muted-foreground uppercase">
              Şirket
            </th>
            <th style={{ ...headerCellStyle, position: 'sticky', left: '100px', zIndex: 3, background: 'hsl(var(--card))' }} className="text-left text-[9px] font-bold text-muted-foreground uppercase">
              <div className="flex flex-col gap-0.5">
                <div className="flex gap-0.5">
                  <Select value={branchFilter} onValueChange={setBranchFilter}>
                    <SelectTrigger className="h-5 text-[9px] px-1 w-[90px]"><SelectValue placeholder="Şube" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tüm Şubeler</SelectItem>
                      {branches?.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={companyFilter} onValueChange={setCompanyFilter}>
                    <SelectTrigger className="h-5 text-[9px] px-1 w-[90px]"><SelectValue placeholder="Şirket" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tüm Şirketler</SelectItem>
                      {companies?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-0.5">
                  <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="h-5 text-[9px] px-1 w-[90px]" />
                  <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="h-5 text-[9px] px-1 w-[90px]" />
                </div>
              </div>
            </th>
            {displayBranches.map(b => (
              <th key={b.id} style={headerCellStyle} className="text-center text-[9px] font-bold text-muted-foreground uppercase leading-tight">
                <div className="truncate" title={b.name}>{abbrev(b.name)}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {displayCompanies.map((company, i) => {
            const ct = companyTotals[company.id] || {};
            const rowBg = i % 2 === 0 ? '' : 'bg-muted/15';
            const stickyBg = i % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.15)';
            return (
              <tr key={company.id} className={`${rowBg} hover:bg-muted/30`}>
                <td style={{ ...cellStyle, position: 'sticky', left: 0, zIndex: 1, background: stickyBg }} className="text-[11px] font-bold text-foreground truncate whitespace-nowrap">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">{company.name}</span>
                    {quotas[company.id] && <span className="text-[8px] font-normal text-blue-500 shrink-0 tabular-nums">%{quotas[company.id]}</span>}
                  </div>
                </td>
                <td style={{ ...cellStyle, position: 'sticky', left: '100px', zIndex: 1, background: stickyBg }}></td>
                {displayBranches.map(branch => {
                  const cell = matrix[company.id]?.[branch.id] || { trafikOran: 0, trafikCount: 0, trafikPrim: 0, totalPrim: 0, lowProduction: false };
                  return (
                    <QuotaCell
                      key={branch.id}
                      trafikOran={cell.trafikOran}
                      trafikCount={cell.trafikCount}
                      trafikPrim={cell.trafikPrim}
                      totalPrim={cell.totalPrim}
                      quota={quotas[company.id] || ''}
                      hideNumbers={hideNumbers}
                      formatPrim={formatPrim}
                      lowProduction={cell.lowProduction}
                      cellStyle={cellStyle}
                    />
                  );
                })}

              </tr>
            );
          })}
        </tbody>

      </table>
    </div>
  );
}