import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import MobileDocumentRows from '@/components/reconciliation/MobileDocumentRows';

const formatTL = (value) =>
  `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)} ₺`;

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { isExtraCommissionRow } from '@/lib/reconciliationUtils';

export default function UploadedDocumentTable({ file, records = [], companies = [], onAssignCompany }) {
  const tableData = file?.extracted_table;
  const headers = tableData?.headers || {};
  const [bankFilter, setBankFilter] = useState('matched');

  // Satırları önce CommissionRecord / BankTransaction kayıtlarından, yoksa extracted_table.rows'tan al
  const rows = records.length > 0
    ? records.map(r => ({
        id: r.id,
        sube: r.sube_kodu || r.raw_row?.sube || '-',
        kaynak: r.kaynak_kodu || r.raw_row?.kaynak || '-',
        acente: r.acente_kodu || r.raw_row?.acente || '-',
        adi: r.acente_adi || r.raw_row?.adi || '-',
        brans: r.brans || r.description || r.note || '-',
        date: r.transaction_date || '-',
        company_name: r.company_name || file?.company_name || 'Tanımsız',
        istihsal: Number(r.istihsal) || 0,
        iptal: Number(r.iptal) || 0,
        net: Number(r.amount) || 0,
      }))
    : (tableData?.rows || []).map((r, idx) => ({
        id: idx,
        sube: r.sube ?? r.Şube ?? '-',
        kaynak: r.kaynak ?? r.Kaynak ?? '-',
        acente: r.acente ?? r.Acente ?? '-',
        adi: r.adi ?? r.Adı ?? '-',
        brans: r.brans ?? r.Branş ?? r.Açıklama ?? '-',
        date: r.Tarih ?? r.date ?? '-',
        company_name: file?.company_name || r.Şirket || 'Tanımsız',
        istihsal: Number(r.istihsal ?? r.İstihsal) || 0,
        iptal: Number(r.iptal ?? r.İptal) || 0,
        net: Number(r.net ?? r['Net Komisyon'] ?? r.Tutar) || 0,
      }));

  if (rows.length === 0) return null;

  const isBank = file?.source === 'banka';
  const isProgram = file?.source === 'program';
  const bankColumns = isBank && Array.isArray(tableData?.columns) && tableData.columns.length > 0 && Array.isArray(tableData?.rows) && tableData.rows.length > 0
    ? tableData.columns
    : null;
  const allBankRawRows = bankColumns ? tableData.rows : null;
  const matchedBankRawRows = allBankRawRows
    ? allBankRawRows.filter(r => r._company && Number(r._amount) > 0)
    : null;
  const incomingBankRawRows = allBankRawRows
    ? allBankRawRows.filter(r => Number(r._amount) > 0)
    : null;
  const bankRawRows = allBankRawRows
    ? (bankFilter === 'matched' ? matchedBankRawRows : bankFilter === 'incoming' ? incomingBankRawRows : allBankRawRows)
    : null;

  const isBelge = !isBank && !isProgram;
  const standardRows = isBelge ? rows.filter(r => !isExtraCommissionRow(r)) : rows;
  const extraRows = isBelge ? rows.filter(r => isExtraCommissionRow(r)) : [];

  const totalIstihsal = standardRows.reduce((s, r) => s + r.istihsal, 0);
  const totalIptal = standardRows.reduce((s, r) => s + r.iptal, 0);
  const totalNet = isBank && bankRawRows
    ? bankRawRows.reduce((s, r) => s + (Number(r._amount) || 0), 0)
    : standardRows.reduce((s, r) => s + r.net, 0);
  const extraTotalIstihsal = extraRows.reduce((s, r) => s + r.istihsal, 0);
  const extraTotalIptal = extraRows.reduce((s, r) => s + r.iptal, 0);
  const extraTotalNet = extraRows.reduce((s, r) => s + r.net, 0);
  const currentCompanyId = file?.company_id || records.find(r => r.company_id)?.company_id || '';
  const currentCompanyName = file?.company_name || records.find(r => r.company_name)?.company_name || 'Tanımsız';

  return (
    <div className="mt-2 rounded-lg border border-border bg-card/90 p-2 sm:p-3 space-y-2.5">
      {isBank && allBankRawRows && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={bankFilter === 'matched' ? 'default' : 'outline'}
              className="h-7 text-xs px-2.5"
              onClick={() => setBankFilter('matched')}
            >
              Sigorta Şirketlerinden Gelen ({matchedBankRawRows.length})
            </Button>
            <Button
              size="sm"
              variant={bankFilter === 'incoming' ? 'default' : 'outline'}
              className="h-7 text-xs px-2.5"
              onClick={() => setBankFilter('incoming')}
            >
              Tüm Gelen Transferler ({incomingBankRawRows.length})
            </Button>
            <Button
              size="sm"
              variant={bankFilter === 'all' ? 'default' : 'outline'}
              className="h-7 text-xs px-2.5"
              onClick={() => setBankFilter('all')}
            >
              Tüm Hesap Hareketleri ({allBankRawRows.length})
            </Button>
          </div>
          <span className="text-xs font-bold text-primary tabular-nums">
            Seçili Toplam: {formatTL(totalNet)}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {headers.document_title && (
            <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold">
              {headers.document_title}
            </span>
          )}
          {headers.document_date && (
            <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground">
              Belge Tarihi: <strong className="text-foreground">{headers.document_date}</strong>
            </span>
          )}
          {headers.agency_code && (
            <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground">
              Acente: <strong className="text-foreground">{headers.agency_code} - {headers.agency_name}</strong>
            </span>
          )}
        </div>

        {!isBank && !isProgram && companies.length > 0 && onAssignCompany && (
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <span className="text-muted-foreground font-medium shrink-0">Sigorta Şirketi:</span>
            <Select value={currentCompanyId} onValueChange={(companyId) => onAssignCompany(file, companyId)}>
              <SelectTrigger className="h-7 flex-1 sm:flex-none sm:w-44 text-xs bg-background">
                <SelectValue placeholder={currentCompanyName} />
              </SelectTrigger>
              <SelectContent>
                {companies.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <MobileDocumentRows rows={rows} isBank={isBank} isProgram={isProgram} bankColumns={bankColumns} bankRawRows={bankRawRows} totalIptal={totalIptal} totalIstihsal={totalIstihsal} totalNet={totalNet} />
      <div className="hidden sm:block overflow-x-auto">
        {isBank && bankColumns ? (
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="uppercase text-muted-foreground bg-muted/40">
                <th className="text-left px-2 py-1.5 whitespace-nowrap">Eşleşen Şirket</th>
                {bankColumns.map(col => (
                  <th key={col} className="text-left px-2 py-1.5 whitespace-nowrap">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bankRawRows.map((rawRow, idx) => (
                <tr key={idx}>
                  <td className="px-2 py-1.5 font-semibold text-primary whitespace-nowrap">
                    {rawRow._company || <span className="text-muted-foreground font-normal">-</span>}
                  </td>
                  {bankColumns.map(col => (
                    <td key={col} className="px-2 py-1.5">{rawRow[col] ?? '-'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold bg-muted/30">
                <td colSpan={bankColumns.length} className="px-2 py-1.5">TOPLAM ({bankRawRows.length} satır)</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-primary">{formatTL(totalNet)}</td>
              </tr>
            </tfoot>
          </table>
        ) : isBank ? (
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="uppercase text-muted-foreground bg-muted/40">
                <th className="text-left px-2 py-1.5">Tarih</th>
                <th className="text-left px-2 py-1.5">Açıklama</th>
                <th className="text-left px-2 py-1.5">Eşleşen Şirket</th>
                <th className="text-right px-2 py-1.5">Tutar</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id}>
                  <td className="px-2 py-1.5 whitespace-nowrap">{row.date}</td>
                  <td className="px-2 py-1.5">{row.brans}</td>
                  <td className="px-2 py-1.5 font-medium">{row.company_name}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-semibold">{formatTL(row.net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold bg-muted/30">
                <td colSpan={3} className="px-2 py-1.5">TOPLAM ({rows.length} satır)</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-primary">{formatTL(totalNet)}</td>
              </tr>
            </tfoot>
          </table>
        ) : isProgram ? (
          <table className="w-full min-w-[520px] text-xs">
            <thead>
              <tr className="uppercase text-muted-foreground bg-muted/40">
                <th className="text-left px-2 py-1.5">Şirket</th>
                <th className="text-left px-2 py-1.5">Ürün / Branş</th>
                <th className="text-right px-2 py-1.5">Komisyon</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id}>
                  <td className="px-2 py-1.5 font-semibold">{row.company_name}</td>
                  <td className="px-2 py-1.5">{row.brans}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-semibold text-emerald-700">{formatTL(row.net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold bg-muted/30">
                <td colSpan={2} className="px-2 py-1.5">TOPLAM ({rows.length} şirket)</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-primary">{formatTL(totalNet)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <table className="w-full min-w-[780px] text-xs">
            <thead>
              <tr className="uppercase text-muted-foreground bg-muted/40">
                <th className="text-left px-2 py-1.5">Şirket</th>
                <th className="text-center px-2 py-1.5">Şube</th>
                <th className="text-center px-2 py-1.5">Kaynak</th>
                <th className="text-center px-2 py-1.5">Acente</th>
                <th className="text-left px-2 py-1.5">Adı / Unvanı</th>
                <th className="text-left px-2 py-1.5">Branş</th>
                <th className="text-right px-2 py-1.5">İptal</th>
                <th className="text-right px-2 py-1.5">İstihsal</th>
                <th className="text-right px-2 py-1.5">Net (İstihsal - İptal)</th>
              </tr>
            </thead>
            <tbody>
              {standardRows.map(row => (
                <tr key={row.id}>
                  <td className="px-2 py-1.5 font-semibold">{currentCompanyName}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{row.sube}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{row.kaynak}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{row.acente}</td>
                  <td className="px-2 py-1.5 truncate max-w-[200px]" title={row.adi}>{row.adi}</td>
                  <td className="px-2 py-1.5 font-medium">{row.brans}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{formatTL(row.iptal)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatTL(row.istihsal)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-semibold text-emerald-700">{formatTL(row.net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold bg-muted/30">
                <td colSpan={6} className="px-2 py-1.5">MUTABAKAT TOPLAMI ({standardRows.length} satır)</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{formatTL(totalIptal)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatTL(totalIstihsal)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-primary">{formatTL(totalNet)}</td>
              </tr>
            </tfoot>
          </table>
        )}

        {extraRows.length > 0 && (
          <div className="mt-3 pt-2 border-t border-amber-500/30 space-y-1.5">
            <div className="text-xs font-bold text-amber-700 uppercase tracking-wider">
              Ek Komisyon Satırları (Mutabakat Dışı — {extraRows.length} satır)
            </div>
            <table className="w-full min-w-[780px] text-xs">
              <thead>
                <tr className="uppercase text-muted-foreground bg-amber-500/10">
                  <th className="text-left px-2 py-1.5">Şirket</th>
                  <th className="text-center px-2 py-1.5">Acente</th>
                  <th className="text-left px-2 py-1.5">Ek Komisyon Açıklaması</th>
                  <th className="text-right px-2 py-1.5">İptal</th>
                  <th className="text-right px-2 py-1.5">İstihsal</th>
                  <th className="text-right px-2 py-1.5">Net Ek Komisyon</th>
                </tr>
              </thead>
              <tbody>
                {extraRows.map(row => (
                  <tr key={row.id}>
                    <td className="px-2 py-1.5 font-semibold">{currentCompanyName}</td>
                    <td className="px-2 py-1.5 text-center tabular-nums">{row.acente}</td>
                    <td className="px-2 py-1.5 font-medium">{row.brans}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{formatTL(row.iptal)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{formatTL(row.istihsal)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums font-bold text-amber-700">{formatTL(row.net)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold bg-amber-500/10">
                  <td colSpan={3} className="px-2 py-1.5">EK KOMİSYON TOPLAMI ({extraRows.length} satır)</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{formatTL(extraTotalIptal)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatTL(extraTotalIstihsal)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-amber-700">{formatTL(extraTotalNet)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}