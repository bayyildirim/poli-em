import React, { useMemo, useEffect, useState } from 'react';
import { ArrowRight, TrendingUp, TrendingDown, Minus } from 'lucide-react';

const STATUS_LABELS = { green: 'Yeşil', yellow: 'Sarı', red: 'Kırmızı' };
const STATUS_COLORS = {
  green: 'bg-emerald-100 text-emerald-800',
  yellow: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
};
const DOT_COLORS = {
  green: 'bg-emerald-500',
  yellow: 'bg-amber-500',
  red: 'bg-red-500',
};

function getStatus(trafikOran, quota, lowProduction) {
  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  if (!hasQuota) return null;
  if (quotaNum >= 100) return 'green';
  const isOver = trafikOran > quotaNum;
  if (isOver && !lowProduction) return 'red';
  if (isOver && lowProduction) return 'yellow';
  return 'green';
}

const STORAGE_KEY = 'quotaMatrixPrevStatuses';

export default function QuotaStatusChanges({
  filteredRecords, displayBranches, displayCompanies, quotas,
  getDashboardTypeName, getPrimTRY, minThresholdNum, hasMinThreshold, minCountNum, hasMinCount,
}) {
  const [prevStatuses, setPrevStatuses] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
  });

  // Adet hesaplama (same as QuotaMatrixTable)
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

  const currentStatuses = useMemo(() => {
    const statuses = {};
    displayCompanies.forEach(company => {
      displayBranches.forEach(branch => {
        const recs = filteredRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = calcTrafikCount(trafikRecs);
        const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;
        const isLowShare = hasMinThreshold && trafikOran < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;
        const lowProduction = isLowShare || isLowCount;
        const status = getStatus(trafikOran, quotas[company.id], lowProduction);
        if (status) {
          const key = `${company.id}__${branch.id}`;
          statuses[key] = status;
        }
      });
    });
    return statuses;
  }, [filteredRecords, displayBranches, displayCompanies, quotas, getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  // Save current statuses to localStorage whenever they change
  useEffect(() => {
    if (Object.keys(currentStatuses).length > 0) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(currentStatuses)); } catch {}
    }
  }, [currentStatuses]);

  const changes = useMemo(() => {
    const result = [];
    const companyMap = {};
    displayCompanies.forEach(c => { companyMap[c.id] = c.name; });
    const branchMap = {};
    displayBranches.forEach(b => { branchMap[b.id] = b.name; });

    Object.entries(currentStatuses).forEach(([key, currentStatus]) => {
      const prevStatus = prevStatuses[key];
      if (prevStatus && prevStatus !== currentStatus) {
        const [companyId, branchId] = key.split('__');
        result.push({
          key,
          companyName: companyMap[companyId] || companyId,
          branchName: branchMap[branchId] || branchId,
          from: prevStatus,
          to: currentStatus,
        });
      }
    });

    // Sort: red changes first, then yellow, then green
    const priority = { red: 0, yellow: 1, green: 2 };
    result.sort((a, b) => (priority[a.to] ?? 3) - (priority[b.to] ?? 3));
    return result;
  }, [currentStatuses, prevStatuses, displayCompanies, displayBranches]);

  const resetBaseline = () => {
    setPrevStatuses(currentStatuses);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(currentStatuses)); } catch {}
  };

  if (changes.length === 0) {
    return (
      <div className="text-xs text-muted-foreground text-center py-3">
        Önceki duruma göre renk değişimi yok
        <button onClick={resetBaseline} className="ml-2 underline text-primary hover:text-primary/80">Mevcut durumu referans al</button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">Kota Durum Değişimleri</h3>
        <button onClick={resetBaseline} className="text-[10px] underline text-primary hover:text-primary/80">Sıfırla</button>
      </div>
      <div className="grid gap-1.5 md:grid-cols-2 lg:grid-cols-3">
        {changes.map(c => {
          const icon = c.to === 'red' ? TrendingDown : c.to === 'green' ? TrendingUp : Minus;
          const Icon = icon;
          return (
            <div key={c.key} className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card text-xs">
              <div className="flex flex-col flex-1 min-w-0">
                <span className="font-semibold text-foreground truncate">{c.companyName}</span>
                <span className="text-muted-foreground truncate">{c.branchName}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${STATUS_COLORS[c.from]}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${DOT_COLORS[c.from]}`} />
                  {STATUS_LABELS[c.from]}
                </span>
                <ArrowRight className="w-3 h-3 text-muted-foreground" />
                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${STATUS_COLORS[c.to]}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${DOT_COLORS[c.to]}`} />
                  {STATUS_LABELS[c.to]}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}