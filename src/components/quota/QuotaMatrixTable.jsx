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

function QuotaCell({ trafikOran, trafikCount, trafikPrim, totalPrim, quota, hideNumbers, formatPrim, lowProduction, isLowCount, isLowShare, cellStyle, trafikPayOrani }) {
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
  let textCls = 'text-foreground';
  const isQuota100 = hasQuota && quotaNum >= 100;
  if (isQuota100) { bg = 'bg-emerald-500'; }
  else if (isHardOver) { bg = 'bg-red-500'; }
  else if (isSoftOver) { bg = 'bg-amber-100'; }
  else if (hasQuota && ratio >= 0.95) { bg = 'bg-yellow-50'; }
  else if (hasQuota) { bg = 'bg-emerald-500'; }

  return (
    <td style={cellStyle} className={`text-center ${bg}`}>
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="cursor-default leading-normal py-[2px] flex flex-col items-end pr-1">
              <div className="flex items-baseline">
                <span className={`text-[13px] font-bold tabular-nums text-foreground`}>
                  {hideNumbers ? '••' : `${trafikOran.toFixed(1)}`}
                </span>
                <span className="text-[8px] text-muted-foreground tabular-nums ml-[2px]">
                  {hideNumbers ? '' : `(${trafikCount})`}
                </span>
              </div>
              {!hideNumbers && trafikPayOrani != null && (
                <span className="text-[9px] tabular-nums text-foreground/50 font-medium leading-none">
                  <span className="text-[7px] opacity-60">TP</span> %{trafikPayOrani.toFixed(1)}
                </span>
              )}
            </div>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs text-xs bg-black text-white border-black">
            <div className="space-y-0.5 py-0.5">
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trafik Oranı (TO):</span><span className="font-bold">%{trafikOran.toFixed(1)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trafik Primi:</span><span className="font-bold">{formatPrim(trafikPrim)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Toplam Prim:</span><span className="font-bold">{formatPrim(totalPrim)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Adet:</span><span className="font-bold">{trafikCount}</span></div>
              {trafikPayOrani != null && <div className="flex justify-between gap-3"><span className="text-muted-foreground">Trafik Payı (TP):</span><span className="font-bold">%{trafikPayOrani.toFixed(1)}</span></div>}
              {hasQuota && <div className="flex justify-between gap-3"><span className="text-muted-foreground">Kota:</span><span className="font-bold">%{quotaNum}</span></div>}
              {isHardOver && <p className="text-red-600 font-medium pt-0.5">⚠ Kota aşıldı</p>}
              {isSoftOver && isLowCount && isLowShare && <p className="text-amber-600 font-medium pt-0.5">⚠ Kota aşıldı — düşük adet & düşük yüzde</p>}
              {isSoftOver && isLowCount && !isLowShare && <p className="text-amber-600 font-medium pt-0.5">⚠ Kota aşıldı — düşük adet</p>}
              {isSoftOver && !isLowCount && isLowShare && <p className="text-amber-600 font-medium pt-0.5">⚠ Kota aşıldı — düşük yüzde</p>}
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
  isFilterMode = false, hideCompanyNames = false,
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

  // Branch totals computed first so matrix can use trafikPayOranı for isLowShare
  const branchTotals = useMemo(() => {
    const totals = {};
    displayBranches.forEach(branch => {
      const recs = filteredRecords.filter(r => r.branch_id === branch.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[branch.id] = { trafikOran: totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0, trafikCount: calcTrafikCount(trafikRecs), totalPrim };
    });
    return totals;
  }, [filteredRecords, displayBranches, getPrimTRY, getDashboardTypeName]);

  // matrix[company.id][branch.id] — companies are rows, branches are columns
  // isLowShare is based on trafikPayOranı (company trafik prim / branch total prim)
  const matrix = useMemo(() => {
    const data = {};
    displayCompanies.forEach(company => {
      data[company.id] = {};
      displayBranches.forEach(branch => {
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
        data[company.id][branch.id] = { trafikOran, trafikCount, trafikPrim, totalPrim, lowProduction: isLowShare, isLowShare, isLowCount, trafikPay: trafikPrim };
      });
    });
    return data;
  }, [filteredRecords, displayBranches, displayCompanies, getPrimTRY, getDashboardTypeName, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum, branchTotals]);

  // Company totals (row totals)
  const companyTotals = useMemo(() => {
    const totals = {};
    displayCompanies.forEach(company => {
      const recs = filteredRecords.filter(r => r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[company.id] = { trafikOran: totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0, trafikCount: calcTrafikCount(trafikRecs) };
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
      <table className="border-collapse" style={{ tableLayout: 'auto' }}>
        <colgroup>
          <col style={{ minWidth: '120px', width: '120px' }} />
          {displayBranches.map(b => <col key={b.id} style={{ minWidth: '75px' }} />)}
        </colgroup>
        <thead className="sticky top-0 z-[2] bg-card">
          <tr>
            <th style={{ ...headerCellStyle, position: 'sticky', left: 0, zIndex: 3, background: 'hsl(var(--card))' }} className="text-left text-[10px] font-bold text-muted-foreground uppercase">
              Şirket
            </th>
            {displayBranches.map(b => (
              <th key={b.id} style={headerCellStyle} className="text-center text-[11px] font-extrabold text-foreground uppercase leading-tight">
                <div className="truncate" title={b.name}>{abbrev(b.name)}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {displayCompanies.map((company, i) => {
            const ct = companyTotals[company.id] || {};
            const quotaNum = parseFloat(quotas[company.id]);
            const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
            const isOver = hasQuota && ct.trafikOran > quotaNum;
            // Check if company-level is low production based on overall trafik pay
            const totalAllPrim = filteredRecords.reduce((s, r) => s + getPrimTRY(r), 0);
            const compTrafikRecs = filteredRecords.filter(r => r.company_id === company.id && getDashboardTypeName(r.policy_type_name) === 'Trafik');
            const compTrafikPrim = compTrafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
            const compTrafikPayOrani = totalAllPrim > 0 ? (compTrafikPrim / totalAllPrim) * 100 : 0;
            const compLowProd = hasMinThreshold && compTrafikPayOrani < minThresholdNum;
            const isHardOver = isOver && !compLowProd;
            const isSoftOver = isOver && compLowProd;
            const ratio = hasQuota ? ct.trafikOran / quotaNum : 0;

            let nameBg = i % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.15)';
            let nameTextCls = 'text-foreground';
            if (isFilterMode) {
              const isQuota100 = hasQuota && quotaNum >= 100;
              if (isQuota100) { nameBg = 'rgb(16 185 129)'; }
              else if (isHardOver) { nameBg = 'rgb(239 68 68)'; }
              else if (isSoftOver) { nameBg = 'rgb(254 243 199)'; }
              else if (hasQuota && ratio >= 0.95) { nameBg = 'rgb(254 252 232)'; }
              else if (hasQuota) { nameBg = 'rgb(16 185 129)'; }
            }

            const rowBg = i % 2 === 0 ? '' : 'bg-muted/15';
            return (
              <tr key={company.id} className={`${rowBg} hover:bg-muted/30`}>
                <td style={{ ...cellStyle, position: 'sticky', left: 0, zIndex: 1, background: nameBg }} className={`text-[11px] font-bold ${nameTextCls} truncate whitespace-nowrap`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">{hideCompanyNames ? `Şirket ${i + 1}` : company.name}</span>
                    {quotas[company.id] && <span className="text-[13px] font-bold shrink-0 tabular-nums text-foreground">%{quotas[company.id]}</span>}
                  </div>
                </td>
                {displayBranches.map(branch => {
                  const cell = matrix[company.id]?.[branch.id] || { trafikOran: 0, trafikCount: 0, trafikPrim: 0, totalPrim: 0, lowProduction: false, isLowShare: false, isLowCount: false, trafikPay: 0 };
                  const branchTotal = branchTotals[branch.id]?.totalPrim || 0;
                  const trafikPayOrani = branchTotal !== 0 ? (cell.trafikPay / branchTotal) * 100 : 0;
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
                      isLowCount={cell.isLowCount}
                      isLowShare={cell.isLowShare}
                      cellStyle={cellStyle}
                      trafikPayOrani={cell.trafikCount === 0 && cell.totalPrim === 0 ? null : trafikPayOrani}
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