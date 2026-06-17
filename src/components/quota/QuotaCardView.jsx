import React, { useMemo } from 'react';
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

// Tek şubeye kilitli kullanıcılar için: her şirket için büyük bir kart
export default function QuotaCardView({
  filteredRecords, branch, displayCompanies, quotas,
  getDashboardTypeName, getPrimTRY, formatPrim, hideNumbers, hideCompanyNames, loading,
}) {
  const branchTotalPrim = useMemo(
    () => filteredRecords.reduce((s, r) => s + getPrimTRY(r), 0),
    [filteredRecords, getPrimTRY]
  );

  const sortedCompanies = useMemo(
    () => [...displayCompanies].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')),
    [displayCompanies]
  );

  const cards = useMemo(() => {
    return sortedCompanies.map(company => {
      const recs = filteredRecords.filter(r => r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikCount = calcTrafikCount(trafikRecs);
      const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
      const trafikPayOrani = branchTotalPrim > 0 ? (trafikPrim / branchTotalPrim) * 100 : 0;

      const baseQuotaNum = parseFloat(quotas[company.id]);
      const extraQuota = typeof branch?.extra_quota_percent === 'number' ? branch.extra_quota_percent : 0;
      const effectiveQuota = !isNaN(baseQuotaNum) && baseQuotaNum > 0 ? baseQuotaNum + extraQuota : NaN;
      const hasQuota = !isNaN(effectiveQuota) && effectiveQuota > 0;
      const isOver = hasQuota && trafikOran > effectiveQuota;

      return { company, totalPrim, trafikPrim, trafikCount, trafikOran, trafikPayOrani, effectiveQuota, hasQuota, isOver };
    }).filter(c => c.totalPrim !== 0 || c.trafikCount !== 0)
      .sort((a, b) => b.trafikOran - a.trafikOran);
  }, [sortedCompanies, filteredRecords, getPrimTRY, getDashboardTypeName, quotas, branch, branchTotalPrim]);

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;
  }

  if (cards.length === 0) {
    return <div className="flex items-center justify-center h-full text-xs text-muted-foreground">Gösterilecek veri yok</div>;
  }

  return (
    <div className="p-2.5 md:p-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 md:gap-3">
        {cards.map((c, i) => {
          let ring = 'border-border';
          let oranColor = 'text-foreground';
          if (c.hasQuota) {
            if (c.isOver) { ring = 'border-rose-300'; oranColor = 'text-rose-600'; }
            else { ring = 'border-emerald-300'; oranColor = 'text-emerald-600'; }
          }
          return (
            <div key={c.company.id} className={`rounded-xl border ${ring} bg-card shadow-sm p-3 flex flex-col`}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <h3 className="text-[13px] font-bold text-foreground leading-tight truncate">
                  {hideCompanyNames ? `Şirket ${i + 1}` : c.company.name}
                </h3>
                {c.hasQuota && (
                  <span className="shrink-0 text-[10px] font-semibold text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                    %{c.effectiveQuota}
                  </span>
                )}
              </div>

              <div className="flex items-end justify-between mb-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Trafik Oranı</p>
                  <div className="flex items-baseline gap-1.5">
                    <span className={`text-2xl font-extrabold tabular-nums ${oranColor}`}>
                      {hideNumbers ? '••' : `%${c.trafikOran.toFixed(1)}`}
                    </span>
                    {!hideNumbers && (
                      <span className="text-[11px] text-muted-foreground font-medium tabular-nums">({c.trafikCount})</span>
                    )}
                  </div>
                </div>
                {c.hasQuota && (
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-1 rounded ${c.isOver ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                    {c.isOver ? 'Kota Aşıldı' : 'Kota İçinde'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border">
                <div className="min-w-0">
                  <p className="text-[10px] text-muted-foreground truncate">Trafik Primi</p>
                  <p className="text-xs font-bold tabular-nums truncate">{hideNumbers ? '•••' : formatPrim(c.trafikPrim)}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-muted-foreground truncate">Toplam Prim</p>
                  <p className="text-xs font-bold tabular-nums truncate">{hideNumbers ? '•••' : formatPrim(c.totalPrim)}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-muted-foreground truncate">Trafik Payı</p>
                  <p className="text-xs font-bold tabular-nums truncate">{hideNumbers ? '•••' : `%${c.trafikPayOrani.toFixed(1)}`}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}