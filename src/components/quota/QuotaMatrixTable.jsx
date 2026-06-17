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

function QuotaCell({ trafikOran, trafikCount, trafikPrim, totalPrim, quota, hideNumbers, formatPrim, isLowCount, isLowShare, cellStyle, trafikPayOrani }) {
  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  const isOver = hasQuota && trafikOran > quotaNum;
  // Sarı: TO > Kota VE TP < eşik VE Adet < eşik
  const isSoftOver = isOver && isLowShare && isLowCount;
  const isHardOver = isOver && !isSoftOver;

  if (trafikCount === 0 && totalPrim === 0) {
    return <td style={cellStyle} className="text-center text-muted-foreground/30 text-[10px]">—</td>;
  }

  let bg = '';
  const isQuota100 = hasQuota && quotaNum >= 100;
  if (isQuota100) { bg = 'bg-emerald-200/70 dark:bg-emerald-500/25'; }
  else if (!isOver && hasQuota) { bg = 'bg-emerald-200/70 dark:bg-emerald-500/25'; }
  else if (isSoftOver) { bg = 'bg-amber-100/80 dark:bg-amber-500/25'; }
  else if (isHardOver) { bg = 'bg-rose-200/80 dark:bg-rose-500/30'; }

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
              {isSoftOver && <p className="text-amber-600 font-medium pt-0.5">⚠ Kota aşıldı — düşük adet & düşük pay</p>}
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

  // Alfabetik sıralama (Türkçe locale)
  const sortedBranches = useMemo(
    () => [...displayBranches].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')),
    [displayBranches]
  );
  const sortedCompanies = useMemo(
    () => [...displayCompanies].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')),
    [displayCompanies]
  );

  // Branch totals computed first so matrix can use trafikPayOranı for isLowShare
  const branchTotals = useMemo(() => {
    const totals = {};
    sortedBranches.forEach(branch => {
      const recs = filteredRecords.filter(r => r.branch_id === branch.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      totals[branch.id] = { trafikOran: totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0, trafikCount: calcTrafikCount(trafikRecs), totalPrim };
    });
    return totals;
  }, [filteredRecords, sortedBranches, getPrimTRY, getDashboardTypeName]);

  // matrix[company.id][branch.id] — companies are rows, branches are columns
  // isLowShare is based on trafikPayOranı (company trafik prim / branch total prim)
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
        data[company.id][branch.id] = { trafikOran, trafikCount, trafikPrim, totalPrim, isLowShare, isLowCount, trafikPay: trafikPrim };
      });
    });
    return data;
  }, [filteredRecords, sortedBranches, sortedCompanies, getPrimTRY, getDashboardTypeName, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum, branchTotals]);

  // Company totals (row totals)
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

  const abbrev = (name) => {
    const s = String(name).trim();
    const parts = s.split(/\s+/);
    if (parts.length === 1) return s.length > 10 ? s.slice(0, 9) + '.' : s;
    const short = parts.slice(0, 2).join(' ');
    return short.length > 14 ? short.slice(0, 13) + '.' : short;
  };

  const cellStyle = { padding: '6px 6px', borderRight: '1px solid hsl(var(--border) / 0.4)', borderBottom: '1px solid hsl(var(--border) / 0.4)' };
  const headerCellStyle = { ...cellStyle, padding: '10px 6px', borderBottom: '2px solid hsl(var(--border))' };

  return (
    <div className="h-full w-full overflow-auto">
      <table className="border-collapse" style={{ tableLayout: 'auto' }}>
        <colgroup>
          <col style={{ minWidth: '120px', width: '120px' }} />
          {sortedBranches.map(b => <col key={b.id} style={{ minWidth: '75px' }} />)}
        </colgroup>
        <thead className="sticky top-0 z-[2] bg-card">
          <tr>
            <th style={{ ...headerCellStyle, position: 'sticky', left: 0, zIndex: 3, background: 'hsl(var(--card))' }} className="text-left text-[10px] font-bold text-muted-foreground uppercase">
              Şirket
            </th>
            {sortedBranches.map(b => (
              <th key={b.id} style={headerCellStyle} className="text-center text-[11px] font-extrabold text-foreground uppercase leading-tight">
                <div className="truncate" title={b.name}>{abbrev(b.name)}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedCompanies.map((company, i) => {
            const ct = companyTotals[company.id] || {};
            const quotaNum = parseFloat(quotas[company.id]);
            const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
            const isOver = hasQuota && ct.trafikOran > quotaNum;
            // Check if company-level is low production based on overall trafik pay and count
            const totalAllPrim = filteredRecords.reduce((s, r) => s + getPrimTRY(r), 0);
            const compTrafikRecs = filteredRecords.filter(r => r.company_id === company.id && getDashboardTypeName(r.policy_type_name) === 'Trafik');
            const compTrafikPrim = compTrafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
            const compTrafikPayOrani = totalAllPrim > 0 ? (compTrafikPrim / totalAllPrim) * 100 : 0;
            const compLowShare = hasMinThreshold && compTrafikPayOrani < minThresholdNum;
            const compLowCount = hasMinCount && ct.trafikCount < minCountNum;
            const isSoftOver = isOver && compLowShare && compLowCount;
            const isHardOver = isOver && !isSoftOver;

            let nameBgStyle = i % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.15)';
            let nameBgCls = '';
            let nameTextCls = 'text-foreground';
            if (isFilterMode) {
              const isQuota100 = hasQuota && quotaNum >= 100;
              if (isQuota100) { nameBgCls = 'bg-emerald-200/70 dark:bg-emerald-500/25'; nameBgStyle = undefined; }
              else if (!isOver && hasQuota) { nameBgCls = 'bg-emerald-200/70 dark:bg-emerald-500/25'; nameBgStyle = undefined; }
              else if (isSoftOver) { nameBgCls = 'bg-amber-100/80 dark:bg-amber-500/25'; nameBgStyle = undefined; }
              else if (isHardOver) { nameBgCls = 'bg-rose-200/80 dark:bg-rose-500/30'; nameBgStyle = undefined; }
            }

            const rowBg = i % 2 === 0 ? '' : 'bg-muted/15';
            return (
              <tr key={company.id} className={`${rowBg} hover:bg-muted/30`}>
                <td style={{ ...cellStyle, position: 'sticky', left: 0, zIndex: 1, background: nameBgStyle || 'hsl(var(--card))' }} className={`text-[11px] font-bold ${nameBgCls} ${nameTextCls} truncate whitespace-nowrap`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">{hideCompanyNames ? `Şirket ${i + 1}` : company.name}</span>
                    {quotas[company.id] && <span className="text-[13px] font-bold shrink-0 tabular-nums text-foreground">%{quotas[company.id]}</span>}
                  </div>
                </td>
                {sortedBranches.map(branch => {
                  const cell = matrix[company.id]?.[branch.id] || { trafikOran: 0, trafikCount: 0, trafikPrim: 0, totalPrim: 0, isLowShare: false, isLowCount: false, trafikPay: 0 };
                  const branchTotal = branchTotals[branch.id]?.totalPrim || 0;
                  const trafikPayOrani = branchTotal !== 0 ? (cell.trafikPay / branchTotal) * 100 : 0;
                  // Şubenin ek kotasını şirket kotasına ekle
                  const baseQuotaNum = parseFloat(quotas[company.id]);
                  const extraQuota = typeof branch.extra_quota_percent === 'number' ? branch.extra_quota_percent : 0;
                  const effectiveQuota = !isNaN(baseQuotaNum) && baseQuotaNum > 0
                    ? String(baseQuotaNum + extraQuota)
                    : (quotas[company.id] || '');
                  return (
                    <QuotaCell
                      key={branch.id}
                      trafikOran={cell.trafikOran}
                      trafikCount={cell.trafikCount}
                      trafikPrim={cell.trafikPrim}
                      totalPrim={cell.totalPrim}
                      quota={effectiveQuota}
                      hideNumbers={hideNumbers}
                      formatPrim={formatPrim}
                      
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