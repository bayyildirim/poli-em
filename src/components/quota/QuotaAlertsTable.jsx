import React from 'react';
import { Badge } from '@/components/ui/badge';

const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

export default function QuotaAlertsTable({ records, branchMap, companyMap, quotas, getRecordDate, getPrimTRY }) {
  return (
    <table className="w-full text-xs">
      <thead className="sticky top-0 z-[1] bg-card border-b-2 border-border">
        <tr>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Tarih</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Şube</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Şirket</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Kota</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Sigortalı</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Poliçe No</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Plaka</th>
          <th className="text-right px-3 py-2 font-semibold text-muted-foreground">Prim</th>
          <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Dosya</th>
        </tr>
      </thead>
      <tbody>
        {records.map((r, i) => {
          const d = r.extracted_data || {};
          const date = getRecordDate(r);
          const dateStr = date ? date.toLocaleDateString('tr-TR') : '—';
          const branch = branchMap[r.branch_id] || '—';
          const company = companyMap[r.company_id] || '—';
          const quotaVal = quotas[r.company_id];
          const sigortali = d.sigortali_adi || d.adi_soyadi || '—';
          const policeNo = d.police_no || '—';
          const plaka = d.plaka || d.arac_plaka || '—';
          const prim = getPrimTRY(r);

          return (
            <tr key={r.id} className={`border-b border-border/50 hover:bg-red-50/50 ${i % 2 === 0 ? '' : 'bg-muted/10'}`}>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{dateStr}</td>
              <td className="px-3 py-2 font-medium whitespace-nowrap">{branch}</td>
              <td className="px-3 py-2 font-medium whitespace-nowrap">{company}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {quotaVal && (
                  <Badge className="bg-red-100 text-red-700 text-[10px] px-1.5 py-0">%{quotaVal}</Badge>
                )}
              </td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[180px] truncate">{sigortali}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{policeNo}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{plaka}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums font-medium">{formatPrim(prim)}</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[200px] truncate text-muted-foreground" title={r.file_name}>{r.file_name || '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}