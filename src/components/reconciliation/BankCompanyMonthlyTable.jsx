import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MONTHS } from '@/lib/reconciliationUtils';
import { ChevronRight, Landmark, Loader2 } from 'lucide-react';
import PaymentBreakdownDialog from '@/components/reconciliation/PaymentBreakdownDialog';

const formatTL = (value) =>
  `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)} ₺`;

// Matris hücrelerinde yer kazanmak için kuruşsuz kısa gösterim (tam tutar ipucu/detayda görünür)
const formatShort = (value) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0));

export default function BankCompanyMonthlyTable({ selectedYear }) {
  const activeYear = String(selectedYear || new Date().getFullYear());
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [selectedPayment, setSelectedPayment] = useState(null);

  const { data: bankTransactions = [], isLoading } = useQuery({
    queryKey: ['bankTransactionsForMatrix', activeYear],
    queryFn: () => base44.entities.BankTransaction.filter({ amount: { $gt: 0 } }, '-transaction_date', 2000),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const isNonCommissionOrPension = (t) => {
    const desc = String(t.description || '').toUpperCase();
    const co = String(t.company_name || '').toUpperCase();
    return desc.includes('YAŞAM') || desc.includes('YASAM') || desc.includes('EMEKLİLİK') || desc.includes('EMEKLILIK')
      || desc.includes('BES PEŞ') || desc.includes('BES PES') || co.includes('YAŞAM') || co.includes('EMEKLİLİK');
  };

  const { incomingList, separatePayments, companyRows, monthTotals, grandTotal, totalCount } = useMemo(() => {
    const yearTxs = bankTransactions.filter(
      t => Number(t.amount) > 0 && String(t.period || '').startsWith(`${activeYear}-`)
    );
    const separate = yearTxs.filter(t => isNonCommissionOrPension(t));
    const incoming = yearTxs.filter(
      t => t.matched && t.company_name && !isNonCommissionOrPension(t)
    );

    const companyMap = new Map();
    const mTotals = Array(12).fill(0);
    let gTotal = 0;

    incoming.forEach(t => {
      const name = t.company_name;
      const monthIdx = Number(String(t.period || '').slice(5, 7)) - 1;
      const amt = Number(t.amount) || 0;
      if (monthIdx < 0 || monthIdx > 11) return;

      if (!companyMap.has(name)) {
        companyMap.set(name, { name, months: Array(12).fill(0), counts: Array(12).fill(0), total: 0, count: 0 });
      }
      const row = companyMap.get(name);
      row.months[monthIdx] += amt;
      row.counts[monthIdx] += 1;
      row.total += amt;
      row.count += 1;
      mTotals[monthIdx] += amt;
      gTotal += amt;
    });

    const sorted = [...companyMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    return { incomingList: incoming, separatePayments: separate, companyRows: sorted, monthTotals: mTotals, grandTotal: gTotal, totalCount: incoming.length };
  }, [bankTransactions, activeYear]);

  const detailRecords = useMemo(() => {
    if (!selectedDetail) return [];
    return incomingList
      .filter(t => {
        if (selectedDetail.company && t.company_name !== selectedDetail.company) return false;
        if (selectedDetail.monthIdx !== null && selectedDetail.monthIdx !== undefined) {
          const mIdx = Number(String(t.period || '').slice(5, 7)) - 1;
          if (mIdx !== selectedDetail.monthIdx) return false;
        }
        return true;
      })
      .sort((a, b) => String(a.transaction_date || '').localeCompare(String(b.transaction_date || '')));
  }, [incomingList, selectedDetail]);

  const detailTotal = useMemo(
    () => detailRecords.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [detailRecords]
  );

  return (
    <Card className="border border-border shadow-sm bg-card">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary" />
              Şirket Bazında Aylık Gelen Komisyon Tablosu ({activeYear})
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Banka hesap hareketlerinden tespit edilen sigorta şirketi komisyon ödemelerinin aylık dağılımı
              <span className="ml-1 opacity-70">(tutarlar ₺, kuruşsuz — tam tutar için hücreye gelin)</span>
            </p>
          </div>
          {companyRows.length > 0 && (
            <div className="text-xs sm:text-sm font-semibold bg-primary/10 text-primary px-3 py-1 rounded-md">
              {companyRows.length} Şirket • {totalCount} Ödeme • Toplam: <span className="tabular-nums font-bold">{formatTL(grandTotal)}</span>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-3 md:p-6 pt-0 md:pt-0">
        {isLoading ? (
          <div className="flex items-center justify-center h-24">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : companyRows.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">
            {activeYear} yılı için sigorta şirketlerinden gelen komisyon ödemesi bulunamadı.
          </p>
        ) : (
          <div className="w-full min-w-0 overflow-x-auto">
            <table className="w-full table-fixed text-[10px] lg:text-[11px]">
              <thead>
                <tr className="uppercase text-muted-foreground bg-muted/40">
                  <th className="w-[15%] text-left px-1.5 py-2 truncate">Sigorta Şirketi</th>
                  {MONTHS.map(m => (
                    <th key={m} className="text-right px-1 py-2 truncate" title={m}>{m}</th>
                  ))}
                  <th className="w-[9%] text-right px-1.5 py-2 bg-primary/10 text-primary truncate">Yıllık</th>
                </tr>
              </thead>
              <tbody>
                {companyRows.map(row => (
                  <tr key={row.name} className="hover:bg-muted/20">
                    <td
                      onClick={() => setSelectedDetail({ company: row.name, monthIdx: null, title: `${row.name} — ${activeYear} Yılı Tüm Ödemeler` })}
                      className="px-1.5 py-1.5 font-bold text-foreground truncate cursor-pointer hover:text-primary"
                      title={`${row.name} (${row.count} işlem)`}
                    >
                      {row.name}
                      <span className="ml-1 text-[9px] font-normal text-muted-foreground">({row.count})</span>
                    </td>
                    {row.months.map((val, idx) => (
                      <td
                        key={idx}
                        onClick={val > 0 ? () => setSelectedDetail({ company: row.name, monthIdx: idx, title: `${row.name} — ${MONTHS[idx]} ${activeYear}` }) : undefined}
                        className={`px-1 py-1.5 text-right tabular-nums truncate ${
                          val > 0 ? 'font-semibold text-emerald-700 cursor-pointer hover:bg-primary/10 hover:underline' : 'text-muted-foreground/40'
                        }`}
                        title={val > 0 ? `${row.name} - ${MONTHS[idx]} ${activeYear}: ${row.counts[idx]} ödeme • ${formatTL(val)} (Detay için tıklayın)` : undefined}
                      >
                        {val > 0 ? formatShort(val) : '-'}
                      </td>
                    ))}
                    <td
                      onClick={() => setSelectedDetail({ company: row.name, monthIdx: null, title: `${row.name} — ${activeYear} Yılı Tüm Ödemeler` })}
                      className="px-1.5 py-1.5 text-right tabular-nums font-bold text-primary truncate bg-primary/5 cursor-pointer hover:bg-primary/15 hover:underline"
                      title={formatTL(row.total)}
                    >
                      {formatShort(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold bg-muted/40 text-foreground">
                  <td className="px-1.5 py-2 truncate" title={`AYLIK TOPLAM (${companyRows.length} Şirket)`}>TOPLAM ({companyRows.length})</td>
                  {monthTotals.map((val, idx) => (
                    <td
                      key={idx}
                      onClick={val > 0 ? () => setSelectedDetail({ company: null, monthIdx: idx, title: `${MONTHS[idx]} ${activeYear} — Tüm Şirket Ödemeleri` }) : undefined}
                      className={`px-1 py-2 text-right tabular-nums truncate ${
                        val > 0 ? 'text-primary cursor-pointer hover:bg-primary/10 hover:underline' : 'text-muted-foreground/40'
                      }`}
                      title={val > 0 ? `${MONTHS[idx]} ${activeYear}: ${formatTL(val)}` : undefined}
                    >
                      {val > 0 ? formatShort(val) : '-'}
                    </td>
                  ))}
                  <td
                    onClick={() => setSelectedDetail({ company: null, monthIdx: null, title: `${activeYear} Yılı — Tüm Şirket Ödemeleri` })}
                    className="px-1.5 py-2 text-right tabular-nums text-primary truncate bg-primary/10 cursor-pointer hover:bg-primary/20 hover:underline"
                    title={formatTL(grandTotal)}
                  >
                    {formatShort(grandTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {separatePayments.length > 0 && (
          <div className="mt-4 pt-3 border-t border-border space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700">
                Komisyon Dışı / Ayrı Şirket Ödemeleri (Yaşam & Emeklilik / BES / Ödül)
              </h4>
              <span className="text-xs font-bold text-amber-700 bg-amber-500/10 px-2.5 py-0.5 rounded">
                {separatePayments.length} İşlem • Toplam: {formatTL(separatePayments.reduce((s, r) => s + (Number(r.amount) || 0), 0))}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="uppercase text-muted-foreground bg-muted/40">
                    <th className="text-left px-2.5 py-1.5 whitespace-nowrap">Tarih</th>
                    <th className="text-left px-2.5 py-1.5 whitespace-nowrap">Şirket</th>
                    <th className="text-left px-2.5 py-1.5">Açıklama</th>
                    <th className="text-left px-2.5 py-1.5 whitespace-nowrap">Kaynak Dosya</th>
                    <th className="text-right px-2.5 py-1.5 whitespace-nowrap">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {separatePayments.map((rec, idx) => (
                    <tr key={rec.id || idx} className="hover:bg-muted/20">
                      <td className="px-2.5 py-1.5 whitespace-nowrap tabular-nums font-medium">{rec.transaction_date || rec.period || '-'}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap font-bold text-amber-700">{rec.company_name || 'ALLİANZ YAŞAM VE EMEKLİLİK'}</td>
                      <td className="px-2.5 py-1.5">{rec.description || '-'}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-muted-foreground">{rec.file_name || '-'}</td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap tabular-nums font-bold text-amber-700">{formatTL(rec.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>

      <Dialog open={Boolean(selectedDetail)} onOpenChange={(open) => !open && setSelectedDetail(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6 text-sm sm:text-base">
              <span>{selectedDetail?.title}</span>
              <span className="text-xs sm:text-sm font-bold text-primary bg-primary/10 px-2.5 py-1 rounded">
                {detailRecords.length} Ödeme • Toplam: {formatTL(detailTotal)}
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 mt-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="uppercase text-muted-foreground bg-muted/40">
                  <th className="text-left px-2.5 py-2 whitespace-nowrap">Tarih</th>
                  {!selectedDetail?.company && <th className="text-left px-2.5 py-2 whitespace-nowrap">Şirket</th>}
                  <th className="text-left px-2.5 py-2">Açıklama</th>
                  <th className="text-left px-2.5 py-2 whitespace-nowrap">Kaynak Dosya</th>
                  <th className="text-right px-2.5 py-2 whitespace-nowrap">Tutar</th>
                  <th className="w-6" />
                </tr>
              </thead>
              <tbody>
                {detailRecords.map((rec, idx) => (
                  <tr
                    key={rec.id || idx}
                    onClick={() => setSelectedPayment(rec)}
                    className="cursor-pointer hover:bg-primary/10"
                    title="Poliçe / komisyon kırılımını görüntüle"
                  >
                    <td className="px-2.5 py-2 whitespace-nowrap tabular-nums font-medium">
                      {rec.transaction_date || rec.period || '-'}
                    </td>
                    {!selectedDetail?.company && (
                      <td className="px-2.5 py-2 whitespace-nowrap font-semibold text-primary">
                        {rec.company_name}
                      </td>
                    )}
                    <td className="px-2.5 py-2">{rec.description || '-'}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap text-muted-foreground">{rec.file_name || '-'}</td>
                    <td className="px-2.5 py-2 text-right whitespace-nowrap tabular-nums font-bold text-emerald-700">
                      {formatTL(rec.amount)}
                    </td>
                    <td className="px-1 py-2 text-muted-foreground">
                      <ChevronRight className="w-3.5 h-3.5" />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold bg-muted/40">
                  <td colSpan={selectedDetail?.company ? 4 : 5} className="px-2.5 py-2">
                    TOPLAM ({detailRecords.length} ödeme)
                  </td>
                  <td className="px-2.5 py-2 text-right tabular-nums text-primary whitespace-nowrap">
                    {formatTL(detailTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </DialogContent>
      </Dialog>

      <PaymentBreakdownDialog
        payment={selectedPayment}
        onBack={() => setSelectedPayment(null)}
        onClose={() => setSelectedPayment(null)}
      />
    </Card>
  );
}