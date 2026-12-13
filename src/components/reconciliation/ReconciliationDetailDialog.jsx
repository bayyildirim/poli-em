import { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ExternalLink, FileSpreadsheet, Landmark, Loader2, Receipt } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { bankPeriodForOffset, commissionPeriodForOffset, foldTr, paymentOffsetMonths, periodLabel, toAmount, weeklyCommissionPeriodForDate } from '@/lib/reconciliationUtils';
import { toast } from 'sonner';

const TYPE_TITLES = {
  company: 'Şirket Mutabakat Detayı',
  belge: 'Şirket Komisyon Belgesi Detayı',
  program: 'Program Komisyonu Detayı',
  diff_program: 'Belge - Program Fark Detayı',
  banka: 'Banka Tahsilatı Detayı',
  diff_banka: 'Banka - Belge Fark Detayı',
  ek_komisyon: 'Ek Komisyon Belge Satırları Detayı (Mutabakat Dışı)',
};

export default function ReconciliationDetailDialog({
  selection,
  onClose,
  commissionRecords = [],
  extraCommissionRecords = [],
  bankTransactions = [],
  allFiles = [],
  offsetByName = {},
  weeklyCompanies = new Set(),
  periods = [],
  formatTL,
}) {
  const [openingUri, setOpeningUri] = useState(null);

  const openFileUri = async (fileUri) => {
    if (!fileUri) return;
    setOpeningUri(fileUri);
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
        file_uri: fileUri,
        expires_in: 900,
      });
      window.open(signed_url, '_blank', 'noopener');
    } catch (err) {
      toast.error('Belge açılamadı: ' + (err?.message || 'Bilinmeyen hata'));
    } finally {
      setOpeningUri(null);
    }
  };

  const data = useMemo(() => {
    if (!selection) return null;
    const { companyName, type } = selection;
    const isAll = !companyName;

    const matchName = (name) => {
      if (isAll) return !/UN[İI]CO/i.test(name || '');
      return (name || 'Tanımsız') === companyName;
    };

    const belgeRecords = commissionRecords
      .filter(r => r.source !== 'program' && matchName(r.company_name))
      .sort((a, b) => String(b.period || '').localeCompare(String(a.period || '')));

    const programRecords = commissionRecords
      .filter(r => r.source === 'program' && matchName(r.company_name))
      .sort((a, b) => String(b.period || '').localeCompare(String(a.period || '')));

    const bankaRecords = bankTransactions
      .filter(t => t.amount > 0 && t.matched && t.company_name && matchName(t.company_name))
      .sort((a, b) => String(b.transaction_date || b.period || '').localeCompare(String(a.transaction_date || a.period || '')));

    // Haftalık ödeyen şirket (örn. Allianz): ödemeler haftalık, komisyon listesi aylık
    const isWeekly = Boolean(companyName) && weeklyCompanies.has(foldTr(companyName));

    const relatedFiles = allFiles.filter(f => f.status !== 'failed' && matchName(f.company_name));
    const fileMap = new Map();
    allFiles.forEach(f => {
      if (!f.file_uri || !f.file_name) return;
      // Aynı dosya adı farklı şirketlerde geçebilir; şirket bilgisiyle eşleştirip
      // şirketsiz anahtarları sadece ilk bulunanla dolduruyoruz (yanlış dosya açılmasın).
      const keys = [
        `${f.source}:${f.period}:${f.company_name || ''}:${f.file_name}`,
        `${f.source}:${f.period}:${f.file_name}`,
        `${f.source}:${f.file_name}`,
      ];
      keys.forEach(k => { if (!fileMap.has(k)) fileMap.set(k, f.file_uri); });
    });

    const extraRecords = (type === 'ek_komisyon' ? [] : extraCommissionRecords)
      .filter(r => matchName(r.company_name));

    // Monthly summary breakdown (banka ödemesi 1 sonraki ay olduğu için komisyon ayına göre eşleştirilir)
    const monthMap = new Map();
    const ensureMonth = (p) => {
      const key = p || 'Tanımsız';
      if (!monthMap.has(key)) monthMap.set(key, { period: key, belge: 0, extra: 0, program: 0, banka: 0 });
      return monthMap.get(key);
    };
    belgeRecords.forEach(r => { ensureMonth(r.period).belge += toAmount(r.amount); });
    extraRecords.forEach(r => { ensureMonth(r.period).extra += toAmount(r.amount); });
    programRecords.forEach(r => { ensureMonth(r.period).program += toAmount(r.amount); });
    const bankCommissionPeriodById = {};
    bankaRecords.forEach(t => {
      const period = isWeekly
        ? (weeklyCommissionPeriodForDate(t.transaction_date, periods)
          || commissionPeriodForOffset(t.period, paymentOffsetMonths(t.company_name, offsetByName)))
        : commissionPeriodForOffset(t.period, paymentOffsetMonths(t.company_name, offsetByName));
      bankCommissionPeriodById[t.id] = period;
      ensureMonth(period).banka += toAmount(t.amount);
    });

    // Haftalık ödeme dökümü: her ödeme günü (Salı) ve toplamı
    const weeklyMap = new Map();
    bankaRecords.forEach(t => {
      const key = String(t.transaction_date || t.period || '').slice(0, 10);
      if (!weeklyMap.has(key)) weeklyMap.set(key, { date: key, total: 0, count: 0 });
      const g = weeklyMap.get(key);
      g.total += toAmount(t.amount);
      g.count += 1;
    });
    const weeklyGroups = [...weeklyMap.values()].sort((a, b) => b.date.localeCompare(a.date));

    const monthlyBreakdown = [...monthMap.values()].sort((a, b) => b.period.localeCompare(a.period));

    const totalBelge = belgeRecords.reduce((s, r) => s + toAmount(r.amount), 0);
    const totalExtra = extraRecords.reduce((s, r) => s + toAmount(r.amount), 0);
    const totalProgram = programRecords.reduce((s, r) => s + toAmount(r.amount), 0);
    const totalBanka = bankaRecords.reduce((s, t) => s + toAmount(t.amount), 0);

    const showBelge = ['company', 'belge', 'diff_program', 'diff_banka', 'ek_komisyon'].includes(type);
    const showProgram = ['company', 'program', 'diff_program'].includes(type);
    const showBanka = ['company', 'banka', 'diff_banka'].includes(type);

    return {
      belgeRecords,
      programRecords,
      bankaRecords,
      relatedFiles,
      fileMap,
      monthlyBreakdown,
      bankCommissionPeriodById,
      weeklyGroups,
      isWeekly,
      totalBelge,
      totalExtra,
      totalProgram,
      totalBanka,
      showBelge,
      showProgram,
      showBanka,
    };
  }, [selection, commissionRecords, extraCommissionRecords, bankTransactions, allFiles, offsetByName, weeklyCompanies, periods]);

  if (!selection || !data) return null;

  const titlePrefix = selection.companyName || 'TÜM ŞİRKETLER';
  const dialogTitle = `${titlePrefix} — ${TYPE_TITLES[selection.type] || 'Detay'}`;

  return (
    <Dialog open={Boolean(selection)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base md:text-lg font-bold flex flex-wrap items-center justify-between gap-2 pr-6">
            <span>{dialogTitle}</span>
            {selection.periodText && (
              <span className="text-xs font-semibold px-2.5 py-1 rounded bg-primary/10 text-primary">
                {selection.periodText}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 space-y-4 pr-1">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {data.showBelge && (
              <div className="rounded-lg border border-border bg-card/70 p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">Belge Komisyonu</p>
                  <p className="text-base font-extrabold text-foreground tabular-nums">{formatTL(data.totalBelge)}</p>
                  <p className="text-[11px] text-muted-foreground">{data.belgeRecords.length} satır</p>
                </div>
                <Receipt className="w-5 h-5 text-primary opacity-75" />
              </div>
            )}
            {data.showProgram && (
              <div className="rounded-lg border border-border bg-card/70 p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">Program Komisyonu</p>
                  <p className="text-base font-extrabold text-foreground tabular-nums">{formatTL(data.totalProgram)}</p>
                  <p className="text-[11px] text-muted-foreground">{data.programRecords.length} satır</p>
                </div>
                <FileSpreadsheet className="w-5 h-5 text-primary opacity-75" />
              </div>
            )}
            {data.showBanka && (
              <div className="rounded-lg border border-border bg-card/70 p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">Banka Tahsilatı</p>
                  <p className="text-base font-extrabold text-emerald-700 tabular-nums">{formatTL(data.totalBanka)}</p>
                  <p className="text-[11px] text-muted-foreground">{data.bankaRecords.length} hareket</p>
                </div>
                <Landmark className="w-5 h-5 text-emerald-600 opacity-75" />
              </div>
            )}
          </div>

          {/* Monthly Breakdown when multiple months exist */}
          {data.monthlyBreakdown.length > 1 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Aylık Kırılım Özeti
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-muted/50 text-muted-foreground uppercase">
                      <th className="text-left px-2.5 py-1.5">Komisyon Dönemi</th>
                      {data.showBanka && (
                        <th className="text-left px-2.5 py-1.5">
                          {(() => {
                            if (data.isWeekly) return 'Tahsilat Dönemi (Haftalık)';
                            const o = paymentOffsetMonths(selection.companyName, offsetByName);
                            return o === 0 ? 'Tahsilat Ayı (Aynı Ay)' : `Tahsilat Ayı (+${o} Ay)`;
                          })()}
                        </th>
                      )}
                      {data.showBelge && <th className="text-right px-2.5 py-1.5">Belge Komisyonu</th>}
                      {data.showProgram && <th className="text-right px-2.5 py-1.5">Program Komisyonu</th>}
                      {data.showBelge && data.showProgram && <th className="text-right px-2.5 py-1.5">Fark (Belge - Program)</th>}
                      {data.showBanka && <th className="text-right px-2.5 py-1.5">Banka Tahsilatı</th>}
                      {data.showBanka && data.showBelge && <th className="text-right px-2.5 py-1.5">Fark (Banka - Belge)</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.monthlyBreakdown.map(m => {
                      const diffProg = m.belge - m.program;
                      const diffBank = m.banka - (m.belge + (m.extra || 0));
                      return (
                        <tr key={m.period} className="hover:bg-muted/30">
                          <td className="px-2.5 py-1.5 font-semibold">{periodLabel(m.period)}</td>
                          {data.showBanka && (
                            <td className="px-2.5 py-1.5 text-muted-foreground">
                              {data.isWeekly
                                ? `${periodLabel(m.period)} (haftalık)`
                                : periodLabel(bankPeriodForOffset(m.period, paymentOffsetMonths(selection.companyName, offsetByName)))}
                            </td>
                          )}
                          {data.showBelge && <td className="px-2.5 py-1.5 text-right tabular-nums">{formatTL(m.belge)}</td>}
                          {data.showProgram && <td className="px-2.5 py-1.5 text-right tabular-nums">{formatTL(m.program)}</td>}
                          {data.showBelge && data.showProgram && (
                            <td className={`px-2.5 py-1.5 text-right tabular-nums font-semibold ${Math.abs(diffProg) > 1 ? 'text-red-600' : 'text-emerald-600'}`}>
                              {formatTL(diffProg)}
                            </td>
                          )}
                          {data.showBanka && <td className="px-2.5 py-1.5 text-right tabular-nums">{formatTL(m.banka)}</td>}
                          {data.showBanka && data.showBelge && (
                            <td className={`px-2.5 py-1.5 text-right tabular-nums font-semibold ${diffBank < -1 ? 'text-red-600' : 'text-emerald-600'}`}>
                              {formatTL(diffBank)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Belge Komisyonu Table */}
          {data.showBelge && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5" />
                Şirket Komisyon Belgesi Satırları ({data.belgeRecords.length})
              </h4>
              {data.belgeRecords.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center border rounded-md bg-muted/20">
                  Bu seçim için komisyon belgesi satırı bulunamadı.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/50 text-muted-foreground uppercase">
                        <th className="text-left px-2 py-1.5">Dönem</th>
                        {!selection.companyName && <th className="text-left px-2 py-1.5">Şirket</th>}
                        <th className="text-left px-2 py-1.5">Branş / Açıklama</th>
                        <th className="text-left px-2 py-1.5">Acente Kodu</th>
                        <th className="text-right px-2 py-1.5">İstihsal</th>
                        <th className="text-right px-2 py-1.5">İptal</th>
                        <th className="text-right px-2 py-1.5">Net Komisyon</th>
                        <th className="text-left px-2 py-1.5">Dosya</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.belgeRecords.map(r => {
                        const uri = data.fileMap.get(`belge:${r.period}:${r.company_name || ''}:${r.file_name}`)
                          || data.fileMap.get(`belge:${r.period}:${r.file_name}`)
                          || data.fileMap.get(`belge:${r.file_name}`);
                        return (
                          <tr key={r.id} className="hover:bg-muted/30">
                            <td className="px-2 py-1.5 whitespace-nowrap font-medium">{periodLabel(r.period)}</td>
                            {!selection.companyName && <td className="px-2 py-1.5 font-semibold">{r.company_name}</td>}
                            <td className="px-2 py-1.5">{r.brans || r.note || '-'}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap">{r.acente_kodu || '-'}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{formatTL(r.istihsal || 0)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{formatTL(r.iptal || 0)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums font-bold">{formatTL(r.amount)}</td>
                            <td className="px-2 py-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate max-w-[160px]" title={r.file_name}>{r.file_name || '-'}</span>
                                {uri && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-5 px-1.5 text-[10px]"
                                    disabled={openingUri === uri}
                                    onClick={() => openFileUri(uri)}
                                  >
                                    {openingUri === uri ? <Loader2 className="w-3 h-3 animate-spin" /> : <ExternalLink className="w-3 h-3" />}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Program Komisyonu Table */}
          {data.showProgram && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Program Komisyon Listesi Satırları ({data.programRecords.length})
              </h4>
              {data.programRecords.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center border rounded-md bg-muted/20">
                  Bu seçim için program komisyon satırı bulunamadı.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/50 text-muted-foreground uppercase">
                        <th className="text-left px-2 py-1.5">Dönem</th>
                        {!selection.companyName && <th className="text-left px-2 py-1.5">Şirket</th>}
                        <th className="text-left px-2 py-1.5">Branş / Açıklama</th>
                        <th className="text-right px-2 py-1.5">İstihsal</th>
                        <th className="text-right px-2 py-1.5">İptal</th>
                        <th className="text-right px-2 py-1.5">Net Komisyon</th>
                        <th className="text-left px-2 py-1.5">Dosya</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.programRecords.map(r => {
                        const uri = data.fileMap.get(`program:${r.period}:${r.company_name || ''}:${r.file_name}`)
                          || data.fileMap.get(`program:${r.period}:${r.file_name}`)
                          || data.fileMap.get(`program:${r.file_name}`);
                        return (
                          <tr key={r.id} className="hover:bg-muted/30">
                            <td className="px-2 py-1.5 whitespace-nowrap font-medium">{periodLabel(r.period)}</td>
                            {!selection.companyName && <td className="px-2 py-1.5 font-semibold">{r.company_name}</td>}
                            <td className="px-2 py-1.5">{r.brans || r.note || '-'}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{formatTL(r.istihsal || 0)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-red-600">{formatTL(r.iptal || 0)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums font-bold">{formatTL(r.amount)}</td>
                            <td className="px-2 py-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate max-w-[160px]" title={r.file_name}>{r.file_name || '-'}</span>
                                {uri && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-5 px-1.5 text-[10px]"
                                    disabled={openingUri === uri}
                                    onClick={() => openFileUri(uri)}
                                  >
                                    {openingUri === uri ? <Loader2 className="w-3 h-3 animate-spin" /> : <ExternalLink className="w-3 h-3" />}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Banka Tahsilatı Table */}
          {data.showBanka && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5" />
                Banka Tahsilat Hareketleri ({data.bankaRecords.length})
              </h4>
              {data.isWeekly && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2 text-[11px] text-muted-foreground leading-relaxed">
                  Bu şirket haftalık ödüyor (cumartesi dahil üretim sonraki Salı). Program komisyon listesi aylık toplam olduğu için haftalık üretimle birebir eşleşmez; haftalık yatan ödemelerin toplamı aylık program/belge komisyonuyla karşılaştırılır.
                </div>
              )}
              {data.isWeekly && data.weeklyGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.weeklyGroups.map(g => (
                    <div key={g.date} className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-2 py-1 text-[11px]">
                      <span className="font-semibold">{g.date.slice(8, 10)}.{g.date.slice(5, 7)}</span>
                      <span className="mx-1 text-muted-foreground">·</span>
                      <span className="font-bold tabular-nums text-emerald-700">{formatTL(g.total)}</span>
                      <span className="ml-1 text-muted-foreground">({g.count})</span>
                    </div>
                  ))}
                </div>
              )}
              {data.bankaRecords.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center border rounded-md bg-muted/20">
                  Bu seçim için banka tahsilat hareketi bulunamadı.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/50 text-muted-foreground uppercase">
                        <th className="text-left px-2 py-1.5">Tahsilat Tarihi</th>
                        <th className="text-left px-2 py-1.5">Komisyon Dönemi</th>
                        {!selection.companyName && <th className="text-left px-2 py-1.5">Şirket</th>}
                        <th className="text-left px-2 py-1.5">Açıklama</th>
                        <th className="text-left px-2 py-1.5">Dosya</th>
                        <th className="text-right px-2 py-1.5">Tutar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.bankaRecords.map(t => (
                        <tr key={t.id} className="hover:bg-muted/30">
                          <td className="px-2 py-1.5 whitespace-nowrap font-medium">{t.transaction_date || '-'}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{periodLabel(data.bankCommissionPeriodById[t.id] || t.period)}</td>
                          {!selection.companyName && <td className="px-2 py-1.5 font-semibold">{t.company_name}</td>}
                          <td className="px-2 py-1.5">{t.description || '-'}</td>
                          <td className="px-2 py-1.5 text-muted-foreground truncate max-w-[160px]" title={t.file_name}>{t.file_name || '-'}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums font-bold text-emerald-700">{formatTL(t.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}