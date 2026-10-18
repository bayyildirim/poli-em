const formatTL = (value) =>
  `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)} ₺`;

// Telefonda tablo yerine kompakt satır kartları
export default function MobileDocumentRows({ rows, isBank, isProgram, bankColumns, bankRawRows, totalIptal, totalIstihsal, totalNet }) {
  if (isBank && bankColumns && bankRawRows) {
    return (
      <div className="sm:hidden space-y-1.5">
        {bankRawRows.map((rawRow, idx) => (
          <div key={idx} className="rounded-md border border-border bg-background/70 px-2.5 py-2 text-xs space-y-1">
            {rawRow._company && (
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground font-medium shrink-0">Eşleşen Şirket:</span>
                <span className="font-bold text-primary text-right break-words">{rawRow._company}</span>
              </div>
            )}
            {bankColumns.map(col => (
              <div key={col} className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground font-medium shrink-0">{col}:</span>
                <span className="font-semibold text-foreground text-right break-words">{rawRow[col] || '-'}</span>
              </div>
            ))}
          </div>
        ))}
        <div className="rounded-md bg-muted/40 px-2.5 py-2 text-xs font-bold flex justify-between">
          <span>TOPLAM ({bankRawRows.length} satır)</span>
          <span className="tabular-nums text-primary">{formatTL(totalNet)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="sm:hidden space-y-1.5">
      {rows.map(row => (
        <div key={row.id} className="rounded-md border border-border bg-background/70 px-2.5 py-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-foreground break-words">
                {isBank ? row.brans : isProgram ? row.company_name : row.brans}
              </p>
              <p className="text-muted-foreground truncate">
                {isBank ? `${row.date} • ${row.company_name}` : isProgram ? row.brans : `Şb ${row.sube} • Kyn ${row.kaynak} • Ac ${row.acente}`}
              </p>
            </div>
            <span className="tabular-nums font-bold text-emerald-700 shrink-0">{formatTL(row.net)}</span>
          </div>
          {!isBank && !isProgram && (
            <div className="flex justify-between mt-1 text-muted-foreground tabular-nums">
              <span>İstihsal: {formatTL(row.istihsal)}</span>
              <span className="text-red-600">İptal: {formatTL(row.iptal)}</span>
            </div>
          )}
        </div>
      ))}
      <div className="rounded-md bg-muted/40 px-2.5 py-2 text-xs font-bold space-y-0.5">
        {!isBank && !isProgram && (
          <div className="flex justify-between tabular-nums font-medium">
            <span>İstihsal: {formatTL(totalIstihsal)}</span>
            <span className="text-red-600">İptal: {formatTL(totalIptal)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>TOPLAM ({rows.length})</span>
          <span className="tabular-nums text-primary">{formatTL(totalNet)}</span>
        </div>
      </div>
    </div>
  );
}