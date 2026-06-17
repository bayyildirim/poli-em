import React, { useMemo, useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2 } from 'lucide-react';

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

export default function QuotaBranchCards({
  filteredRecords, displayBranches, company, quota,
  getDashboardTypeName, getPrimTRY, formatPrim, hideNumbers, loading,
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

  // Şube sıralama: ŞUBE içerenler önce, sonra TSY ile başlayanlar, sonra diğerleri (alfabetik)
  const sortedBranches = useMemo(() => {
    return [...displayBranches].sort((a, b) => {
      const na = (a.name || '').toLocaleUpperCase('tr-TR');
      const nb = (b.name || '').toLocaleUpperCase('tr-TR');
      const rank = (n) => n.includes('ŞUBE') ? 0 : (n.startsWith('TSY') ? 1 : 2);
      const ra = rank(na); const rb = rank(nb);
      if (ra !== rb) return ra - rb;
      return na.localeCompare(nb, 'tr');
    });
  }, [displayBranches]);

  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;

  const branchData = useMemo(() => {
    return sortedBranches.map(branch => {
      const branchRecs = filteredRecords.filter(r => r.branch_id === branch.id);
      const branchTotalPrim = branchRecs.reduce((s, r) => s + getPrimTRY(r), 0);

      const recs = branchRecs.filter(r => r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikCount = calcTrafikCount(trafikRecs);
      const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
      const trafikPayOrani = branchTotalPrim > 0 ? (trafikPrim / branchTotalPrim) * 100 : 0;

      // Şubenin ek kotasını şirket kotasına ekle
      const extraQuota = typeof branch.extra_quota_percent === 'number' ? branch.extra_quota_percent : 0;
      const effectiveQuota = hasQuota ? quotaNum + extraQuota : NaN;
      const hasEffQuota = !isNaN(effectiveQuota) && effectiveQuota > 0;
      const isOver = hasEffQuota && trafikOran > effectiveQuota;
      const isLowShare = hasMinThreshold && trafikPayOrani < minThresholdNum;
      const isLowCount = hasMinCount && trafikCount < minCountNum;
      const isSoftOver = isOver && isLowShare && isLowCount;
      const isHardOver = isOver && !isSoftOver;

      return {
        branch, trafikOran, trafikCount, trafikPrim, totalPrim, trafikPayOrani,
        effectiveQuota, hasEffQuota, isOver, isSoftOver, isHardOver,
        empty: trafikCount === 0 && totalPrim === 0,
      };
    });
  }, [sortedBranches, filteredRecords, company, getPrimTRY, getDashboardTypeName, hasQuota, quotaNum, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;
  }

  if (sortedBranches.length === 0) {
    return <div className="flex items-center justify-center h-full text-xs text-muted-foreground">Gösterilecek veri yok</div>;
  }

  return (
    <div className="p-3 md:p-4">
      {/* Şirket başlığı */}
      <div className="flex items-center gap-2 mb-3">
        <span className="text-sm md:text-base font-bold text-foreground">{company.name}</span>
        {hasQuota && <span className="text-xs font-bold text-muted-foreground">Kota %{quotaNum}</span>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
        {branchData.map(d => {
          let bg = 'bg-card';
          let ring = 'border-border/60';
          if (!d.empty) {
            if (d.hasEffQuota && !d.isOver) { bg = 'bg-emerald-50 dark:bg-emerald-500/15'; ring = 'border-emerald-200 dark:border-emerald-500/30'; }
            else if (d.isSoftOver) { bg = 'bg-amber-50 dark:bg-amber-500/15'; ring = 'border-amber-200 dark:border-amber-500/30'; }
            else if (d.isHardOver) { bg = 'bg-rose-50 dark:bg-rose-500/15'; ring = 'border-rose-200 dark:border-rose-500/30'; }
          }
          return (
            <div key={d.branch.id} className={`rounded-xl border ${ring} ${bg} p-3 flex flex-col shadow-sm`}>
              <p className="text-[11px] font-bold text-foreground uppercase tracking-tight truncate leading-tight" title={d.branch.name}>
                {d.branch.name}
              </p>
              {d.empty ? (
                <div className="flex-1 flex items-center justify-center py-3 text-muted-foreground/40 text-lg">—</div>
              ) : (
                <>
                  <div className="flex items-baseline gap-1 mt-1.5">
                    <span className="text-2xl font-extrabold tabular-nums text-foreground leading-none">
                      {hideNumbers ? '••' : d.trafikOran.toFixed(1)}
                    </span>
                    {!hideNumbers && <span className="text-[11px] text-muted-foreground tabular-nums">({d.trafikCount})</span>}
                  </div>
                  {!hideNumbers && (
                    <div className="mt-1.5 space-y-0.5 text-[10px] text-muted-foreground tabular-nums">
                      <div className="flex justify-between"><span>Trafik Payı</span><span className="font-semibold text-foreground/70">%{d.trafikPayOrani.toFixed(1)}</span></div>
                      <div className="flex justify-between"><span>Trafik Primi</span><span className="font-semibold text-foreground/70">{formatPrim(d.trafikPrim)}</span></div>
                      <div className="flex justify-between"><span>Toplam Prim</span><span className="font-semibold text-foreground/70">{formatPrim(d.totalPrim)}</span></div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}