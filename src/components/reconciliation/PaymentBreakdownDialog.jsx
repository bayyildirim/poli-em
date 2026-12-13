import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowLeft, FileSpreadsheet, Loader2 } from 'lucide-react';
import { commissionPeriodForBank, foldTr, isExtraCommissionRow, periodLabel, toAmount } from '@/lib/reconciliationUtils';

// Satır sırası: standart belge → ek komisyon → program listesi
const rowGroup = (r) => (r.source === 'program' ? 2 : isExtraCommissionRow(r) ? 1 : 0);

const formatTL = (value) =>
  `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)} ₺`;

const SOURCE_LABEL = { belge: 'Komisyon Belgesi', program: 'Program Listesi' };

export default function PaymentBreakdownDialog({ payment, onBack, onClose }) {
  const companyName = payment?.company_name || '';
  const commissionPeriod = payment?.period ? commissionPeriodForBank(payment.period, companyName) : null;

  // Önce şirket kuralına göre hesaplanan komisyon dönemi, bulunamazsa ödemenin kendi dönemi denenir
  const periodsToTry = useMemo(() => {
    const list = [];
    if (commissionPeriod) list.push(commissionPeriod);
    if (payment?.period && payment.period !== commissionPeriod) list.push(payment.period);
    return list;
  }, [commissionPeriod, payment?.period]);

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['paymentBreakdown', companyName, periodsToTry.join(',')],
    enabled: Boolean(payment && periodsToTry.length),
    queryFn: () => base44.entities.CommissionRecord.filter({ period: { $in: periodsToTry } }, '-created_date', 500),
    staleTime: 60_000,
  });

  const { rows, shownPeriod } = useMemo(() => {
    const target = foldTr(companyName);
    if (!target) return { rows: [], shownPeriod: commissionPeriod };
    const matched = records.filter(r => {
      const n = foldTr(r.company_name || '');
      return n && (n === target || n.includes(target) || target.includes(n));
    });
    const primary = matched.filter(r => r.period === commissionPeriod);
    const list = primary.length > 0 ? primary : matched;
    return {
      shownPeriod: list[0]?.period || commissionPeriod,
      rows: list.sort((a, b) => rowGroup(a) - rowGroup(b) || toAmount(b.amount) - toAmount(a.amount)),
    };
  }, [records, companyName, commissionPeriod]);

  // Program listesi tek satırlık "Tüm Ürünler" toplamı; ek komisyonlar ise belge toplamından ayrı izleniyor
  const belgeRows = rows.filter(r => r.source !== 'program');
  const extraRows = belgeRows.filter(isExtraCommissionRow);
  const standardBelgeRows = belgeRows.filter(r => !isExtraCommissionRow(r));
  const programRows = rows.filter(r => r.source === 'program');
  const belgeTotal = standardBelgeRows.reduce((sum, r) => sum + toAmount(r.amount), 0);
  const extraTotal = extraRows.reduce((sum, r) => sum + toAmount(r.amount), 0);
  const programTotal = programRows.reduce((sum, r) => sum + toAmount(r.amount), 0);
  const paymentAmount = toAmount(payment?.amount);
  // Belge yoksa (bazı dönemlerde sadece program listesi var) karşılaştırma program toplamına göre yapılır
  const hasBelge = standardBelgeRows.length > 0;
  const baseline = hasBelge ? belgeTotal : programTotal;
  const diff = paymentAmount - baseline;

  return (
    <Dialog open={Boolean(payment)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6 text-sm sm:text-base">
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onBack} title="Ödeme listesine dön">
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <span className="truncate">{companyName || 'Şirket'} — {payment?.transaction_date || payment?.period}</span>
            <span className="ml-auto shrink-0 text-xs sm:text-sm font-bold text-primary bg-primary/10 px-2.5 py-1 rounded tabular-nums">
              {formatTL(paymentAmount)}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="mt-1 space-y-1 text-[11px] text-muted-foreground">
          <p className="flex flex-wrap items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>{payment?.file_name || 'Kaynak dosya yok'}</span>
            {shownPeriod && (
              <span className="font-semibold text-foreground/70">
                • Komisyon dönemi: {periodLabel(shownPeriod)}
              </span>
            )}
          </p>
          {payment?.description && <p className="truncate" title={payment.description}>{payment.description}</p>}
        </div>

        <div className="overflow-y-auto flex-1 mt-2">
          {isLoading ? (
            <div className="flex items-center justify-center h-24">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : rows.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              {periodLabel(shownPeriod)} dönemi için {companyName || 'bu şirkete'} ait komisyon kırılımı bulunamadı.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="uppercase text-muted-foreground bg-muted/40">
                  <th className="text-left px-2.5 py-2 whitespace-nowrap">Kaynak</th>
                  <th className="text-left px-2.5 py-2">Branş / Ürün</th>
                  <th className="text-left px-2.5 py-2 whitespace-nowrap">Dosya</th>
                  <th className="text-right px-2.5 py-2 whitespace-nowrap">Net Komisyon</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={r.id || idx} className="hover:bg-muted/20">
                    <td className="px-2.5 py-2 whitespace-nowrap font-semibold text-primary">
                      {SOURCE_LABEL[r.source] || r.source || '-'}
                    </td>
                    <td className="px-2.5 py-2">{r.brans || r.note || '-'}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap text-muted-foreground">{r.file_name || '-'}</td>
                    <td className="px-2.5 py-2 text-right whitespace-nowrap tabular-nums font-bold text-emerald-700">
                      {formatTL(r.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {hasBelge && (
                  <tr className="font-bold bg-muted/40">
                    <td colSpan={3} className="px-2.5 py-2">BELGE KOMİSYON TOPLAMI ({standardBelgeRows.length} satır)</td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatTL(belgeTotal)}</td>
                  </tr>
                )}
                {extraRows.length > 0 && (
                  <tr className="bg-muted/20">
                    <td colSpan={3} className="px-2.5 py-2">
                      EK KOMİSYON TOPLAMI ({extraRows.length} satır)
                      <span className="ml-1 text-[10px] font-normal text-muted-foreground">belge toplamına dahil değil</span>
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{formatTL(extraTotal)}</td>
                  </tr>
                )}
                {programRows.length > 0 && (
                  <tr className="bg-muted/20">
                    <td colSpan={3} className="px-2.5 py-2">
                      PROGRAM LİSTESİ TOPLAMI ({programRows.length} satır)
                      {hasBelge && (
                        <span className="ml-1 text-[10px] font-normal text-muted-foreground">ayrı ölçüm, belgeye eklenmez</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{formatTL(programTotal)}</td>
                  </tr>
                )}
                <tr className="bg-muted/20">
                  <td colSpan={3} className="px-2.5 py-2">BANKA ÖDEMESİ</td>
                  <td className="px-2.5 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{formatTL(paymentAmount)}</td>
                </tr>
                <tr className="bg-muted/20">
                  <td colSpan={3} className="px-2.5 py-2">FARK (Ödeme − {hasBelge ? 'Belge' : 'Program'})</td>
                  <td className={`px-2.5 py-2 text-right tabular-nums font-semibold whitespace-nowrap ${Math.abs(diff) > 1 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {formatTL(diff)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}