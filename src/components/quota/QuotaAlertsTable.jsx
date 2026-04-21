import React from 'react';

const formatDate = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

export default function QuotaAlertsTable({ records, branchMap, companyMap, quotas, getRecordDate, getPrimTRY, redCells }) {
  // Build flat rows for red-cell trafik records
  const redCellSet = new Set((redCells || []).map(c => `${c.branchId}__${c.companyId}`));
  const redCellOranMap = {};
  (redCells || []).forEach(c => { redCellOranMap[`${c.branchId}__${c.companyId}`] = c.branchTrafikOran; });

  const rows = records
    .filter(r => redCellSet.has(`${r.branch_id}__${r.company_id}`))
    .map(r => {
      const d = r.extracted_data || {};
      return {
        id: r.id,
        date: getRecordDate(r),
        branchName: branchMap[r.branch_id] || '—',
        companyName: companyMap[r.company_id] || '—',
        quota: quotas[r.company_id] || '—',
        branchTrafikOran: redCellOranMap[`${r.branch_id}__${r.company_id}`] ?? null,
        sigortali: d.sigortali_adi || d.adi_soyadi || '—',
        policeNo: d.police_no || '—',
        plaka: d.plaka || d.arac_plaka || '—',
        prim: getPrimTRY(r),
        fileName: r.file_name || '—',
      };
    })
    .sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return b.date - a.date;
    });

  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">
        Kırmızı kotalı hücrelerde trafik poliçesi bulunamadı.
      </div>
    );
  }

  return (
    <div className="overflow-auto border border-border rounded-lg bg-card">
      <table className="w-full text-xs">
        <thead className="sticky top-0 z-[1] bg-muted/80">
          <tr>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Tanzim Tarihi</th>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Şube</th>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Şirket</th>
            <th className="text-center px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Kota</th>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Sigortalı</th>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Poliçe No</th>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Plaka</th>
            <th className="text-right px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Prim</th>
            <th className="text-left px-3 py-2 font-semibold text-muted-foreground whitespace-nowrap">Dosya</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id} className={`border-t border-border/50 hover:bg-muted/20 ${i % 2 === 0 ? '' : 'bg-muted/10'}`}>
              <td className="px-3 py-1.5 whitespace-nowrap">{formatDate(row.date)}</td>
              <td className="px-3 py-1.5 whitespace-nowrap font-medium text-blue-700">{row.branchName}</td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.companyName}</td>
              <td className="px-3 py-1.5 text-center">
                <span className="inline-block bg-red-100 text-red-700 rounded px-1.5 py-0.5 text-[10px] font-bold">%{row.quota}</span>
                {row.branchTrafikOran != null && (
                  <span className="inline-block bg-orange-100 text-orange-700 rounded px-1.5 py-0.5 text-[10px] font-bold ml-1">%{row.branchTrafikOran}</span>
                )}
              </td>
              <td className="px-3 py-1.5 truncate max-w-[200px]">{row.sigortali}</td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.policeNo}</td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.plaka}</td>
              <td className="px-3 py-1.5 text-right whitespace-nowrap font-medium">{formatPrim(row.prim)}</td>
              <td className="px-3 py-1.5 truncate max-w-[250px] text-muted-foreground" title={row.fileName}>{row.fileName}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}