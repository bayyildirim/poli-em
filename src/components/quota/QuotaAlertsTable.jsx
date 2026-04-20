import React, { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronRight } from 'lucide-react';

const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

export default function QuotaAlertsTable({ records, branchMap, companyMap, quotas, getRecordDate, getPrimTRY, redCells }) {
  // Grupla: şube → şirket → poliçeler
  const grouped = useMemo(() => {
    const map = {};
    records.forEach(r => {
      const branchId = r.branch_id;
      const companyId = r.company_id;
      if (!map[branchId]) map[branchId] = {};
      if (!map[branchId][companyId]) map[branchId][companyId] = [];
      map[branchId][companyId].push(r);
    });
    // Şube ismine göre sırala
    const sortedBranches = Object.keys(map).sort((a, b) =>
      (branchMap[a] || '').localeCompare(branchMap[b] || '', 'tr')
    );
    return sortedBranches.map(branchId => ({
      branchId,
      branchName: branchMap[branchId] || branchId,
      companies: Object.keys(map[branchId]).sort((a, b) =>
        (companyMap[a] || '').localeCompare(companyMap[b] || '', 'tr')
      ).map(companyId => ({
        companyId,
        companyName: companyMap[companyId] || companyId,
        records: map[branchId][companyId].sort((a, b) => {
          const da = getRecordDate(a);
          const db = getRecordDate(b);
          if (!da || !db) return 0;
          return db - da;
        })
      }))
    }));
  }, [records, branchMap, companyMap, getRecordDate]);

  const [collapsed, setCollapsed] = useState({});

  const toggleBranch = (branchId) => {
    setCollapsed(prev => ({ ...prev, [branchId]: !prev[branchId] }));
  };

  if (grouped.length === 0) return null;

  return (
    <div className="divide-y divide-border">
      {grouped.map(({ branchId, branchName, companies }) => {
        const totalCount = companies.reduce((s, c) => s + c.records.length, 0);
        const isCollapsed = collapsed[branchId];
        return (
          <div key={branchId}>
            {/* Şube başlığı */}
            <button
              type="button"
              onClick={() => toggleBranch(branchId)}
              className="w-full flex items-center gap-2 px-3 py-2.5 bg-muted/30 hover:bg-muted/50 transition-colors sticky top-0 z-[2]"
            >
              {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
              <span className="text-sm font-bold text-foreground">{branchName}</span>
              <Badge variant="outline" className="text-[10px] ml-1">{totalCount} poliçe</Badge>
              <span className="text-[10px] text-muted-foreground ml-auto">
                {companies.length} kırmızı şirket
              </span>
            </button>

            {!isCollapsed && companies.map(({ companyId, companyName, records: compRecords }) => {
              const quotaVal = quotas[companyId];
              const cellInfo = redCells?.[`${companyId}__${branchId}`];
              return (
                <div key={companyId}>
                  {/* Şirket alt başlığı */}
                  <div className="flex items-center gap-2 px-4 py-1.5 bg-red-50/60 border-b border-red-100">
                    <span className="text-xs font-semibold text-red-800">{companyName}</span>
                    {quotaVal && <Badge className="bg-red-100 text-red-700 text-[10px] px-1.5 py-0">Kota %{quotaVal}</Badge>}
                    {cellInfo && (
                      <span className="text-[10px] text-red-600 ml-auto tabular-nums">
                        TO: %{cellInfo.trafikOran.toFixed(1)} · Adet: {cellInfo.trafikCount} · {compRecords.length} poliçe
                      </span>
                    )}
                  </div>
                  {/* Poliçe tablosu */}
                  <table className="w-full text-xs">
                    <thead className="bg-card/80">
                      <tr className="border-b border-border/40">
                        <th className="text-left px-4 py-1.5 font-medium text-muted-foreground w-[85px]">Tarih</th>
                        <th className="text-left px-2 py-1.5 font-medium text-muted-foreground">Sigortalı</th>
                        <th className="text-left px-2 py-1.5 font-medium text-muted-foreground w-[100px]">Poliçe No</th>
                        <th className="text-left px-2 py-1.5 font-medium text-muted-foreground w-[95px]">Plaka</th>
                        <th className="text-right px-2 py-1.5 font-medium text-muted-foreground w-[90px]">Prim</th>
                        <th className="text-left px-2 py-1.5 font-medium text-muted-foreground">Dosya</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compRecords.map((r, i) => {
                        const d = r.extracted_data || {};
                        const date = getRecordDate(r);
                        const dateStr = date ? date.toLocaleDateString('tr-TR') : '—';
                        const sigortali = d.sigortali_adi || d.adi_soyadi || '—';
                        const policeNo = d.police_no || '—';
                        const plaka = d.plaka || d.arac_plaka || '—';
                        const prim = getPrimTRY(r);

                        return (
                          <tr key={r.id} className={`border-b border-border/30 hover:bg-red-50/40 ${i % 2 === 0 ? '' : 'bg-muted/10'}`}>
                            <td className="px-4 py-1.5 whitespace-nowrap tabular-nums">{dateStr}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap max-w-[200px] truncate">{sigortali}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{policeNo}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{plaka}</td>
                            <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums font-medium">{formatPrim(prim)}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap max-w-[180px] truncate text-muted-foreground" title={r.file_name}>{r.file_name || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}