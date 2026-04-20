import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const formatDate = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

export default function QuotaAlertsTable({ records, branchMap, companyMap, quotas, getRecordDate, getPrimTRY, redCells }) {
  const [expandedGroups, setExpandedGroups] = useState(new Set());

  // Group records by branch → company, only for red cells
  const grouped = useMemo(() => {
    const redCellSet = new Set((redCells || []).map(c => `${c.branchId}__${c.companyId}`));
    const result = {};

    records.forEach(r => {
      const key = `${r.branch_id}__${r.company_id}`;
      if (!redCellSet.has(key)) return;

      if (!result[r.branch_id]) result[r.branch_id] = {};
      if (!result[r.branch_id][r.company_id]) result[r.branch_id][r.company_id] = [];
      result[r.branch_id][r.company_id].push(r);
    });

    // Sort records within each group by date desc
    Object.values(result).forEach(companies => {
      Object.values(companies).forEach(recs => {
        recs.sort((a, b) => {
          const da = getRecordDate(a);
          const db = getRecordDate(b);
          if (!da && !db) return 0;
          if (!da) return 1;
          if (!db) return -1;
          return db - da;
        });
      });
    });

    return result;
  }, [records, redCells, getRecordDate]);

  const branchIds = Object.keys(grouped);

  const toggleGroup = (key) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (branchIds.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">
        Kırmızı kotalı hücrelerde trafik poliçesi bulunamadı.
      </div>
    );
  }

  const totalRecords = Object.values(grouped).reduce((s, companies) =>
    s + Object.values(companies).reduce((s2, recs) => s2 + recs.length, 0), 0
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">{totalRecords}</Badge>
        <span>kırmızı kotalı hücrelerde trafik poliçesi</span>
      </div>

      {branchIds.map(branchId => {
        const branchName = branchMap[branchId] || branchId;
        const companyIds = Object.keys(grouped[branchId]);
        const branchTotal = companyIds.reduce((s, cid) => s + grouped[branchId][cid].length, 0);

        return (
          <div key={branchId} className="border border-border rounded-lg overflow-hidden">
            <button
              onClick={() => toggleGroup(branchId)}
              className="w-full flex items-center gap-2 px-3 py-2 bg-muted/50 hover:bg-muted text-left"
            >
              {expandedGroups.has(branchId) ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              <span className="text-sm font-bold">{branchName}</span>
              <Badge variant="outline" className="text-[10px] ml-auto">{branchTotal} poliçe</Badge>
            </button>

            {expandedGroups.has(branchId) && companyIds.map(companyId => {
              const companyName = companyMap[companyId] || companyId;
              const recs = grouped[branchId][companyId];
              const quota = quotas[companyId] || '—';
              const groupKey = `${branchId}__${companyId}`;

              return (
                <div key={companyId} className="border-t border-border">
                  <button
                    onClick={() => toggleGroup(groupKey)}
                    className="w-full flex items-center gap-2 px-5 py-1.5 bg-red-50/50 hover:bg-red-50 text-left"
                  >
                    {expandedGroups.has(groupKey) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    <span className="text-xs font-semibold text-red-700">{companyName}</span>
                    <span className="text-[10px] text-red-500">Kota: %{quota}</span>
                    <Badge className="bg-red-100 text-red-700 text-[10px] ml-auto">{recs.length}</Badge>
                  </button>

                  {expandedGroups.has(groupKey) && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-muted/30">
                            <th className="text-left px-3 py-1 font-medium text-muted-foreground">Tarih</th>
                            <th className="text-left px-3 py-1 font-medium text-muted-foreground">Sigortalı</th>
                            <th className="text-left px-3 py-1 font-medium text-muted-foreground">Poliçe No</th>
                            <th className="text-left px-3 py-1 font-medium text-muted-foreground">Plaka</th>
                            <th className="text-right px-3 py-1 font-medium text-muted-foreground">Prim</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recs.map(r => {
                            const d = r.extracted_data || {};
                            return (
                              <tr key={r.id} className="border-t border-border/50 hover:bg-muted/20">
                                <td className="px-3 py-1 whitespace-nowrap">{formatDate(getRecordDate(r))}</td>
                                <td className="px-3 py-1 truncate max-w-[180px]">{d.sigortali_adi || d.adi_soyadi || '—'}</td>
                                <td className="px-3 py-1 whitespace-nowrap">{d.police_no || '—'}</td>
                                <td className="px-3 py-1 whitespace-nowrap">{d.plaka || d.arac_plaka || '—'}</td>
                                <td className="px-3 py-1 text-right whitespace-nowrap font-medium">{formatPrim(getPrimTRY(r))}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}