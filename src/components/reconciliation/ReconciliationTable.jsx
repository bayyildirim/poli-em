import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, XCircle } from 'lucide-react';

const tolerance = (belge) => Math.max(1, belge * 0.005);

// Belge ↔ Program karşılaştırması
const docStatus = (row) => {
  if (row.belge <= 0 && row.program <= 0) return { label: 'B/P veri yok', className: 'text-muted-foreground', icon: AlertTriangle };
  if (row.belge <= 0) return { label: 'B/P belge eksik', className: 'text-amber-600', icon: AlertTriangle };
  if (row.program <= 0) return { label: 'B/P programda yok', className: 'text-amber-600', icon: AlertTriangle };
  if (Math.abs(row.belge - row.program) <= tolerance(row.belge)) return { label: 'B/P uyumlu', className: 'text-emerald-600', icon: CheckCircle2 };
  return { label: 'B/P fark var', className: 'text-red-600', icon: XCircle };
};

// Banka ↔ (Belge + Ek Komisyon) karşılaştırması
const bankStatus = (row, totalBelgeAll) => {
  if ((row.banka || 0) === 0) return { label: 'Banka veri yok', className: 'text-muted-foreground', icon: AlertTriangle };
  if (totalBelgeAll <= 0) return { label: 'Banka belge eksik', className: 'text-amber-600', icon: AlertTriangle };
  if (Math.abs(row.banka - totalBelgeAll) <= tolerance(totalBelgeAll)) return { label: 'Banka uyumlu', className: 'text-emerald-600', icon: CheckCircle2 };
  return { label: 'Banka fark var', className: 'text-red-600', icon: XCircle };
};

// Program ↔ Banka karşılaştırması (şirket bazlı yatma kuralı)
const programBankStatus = (row) => {
  const target = row.banka || 0;
  if (row.program <= 0) return { label: 'Program veri yok', className: 'text-muted-foreground', icon: AlertTriangle };
  if (target === 0) return { label: 'Program tahsilatı yok', className: 'text-amber-600', icon: AlertTriangle };
  if (Math.abs(target - row.program) <= tolerance(row.program)) return { label: 'Program banka uyumlu', className: 'text-emerald-600', icon: CheckCircle2 };
  return { label: 'Program banka fark', className: 'text-red-600', icon: XCircle };
};

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const SORT_ACCESSORS = {
  belge: (r) => r.belge || 0,
  program: (r) => r.program || 0,
  diff_program: (r) => (r.belge || 0) - (r.program || 0),
  extra: (r) => r.extra || 0,
  banka: (r) => r.banka || 0,
  diff_banka: (r) => (r.banka || 0) - ((r.belge || 0) + (r.extra || 0)),
};

function SortHeader({ colKey, label, sort, onSort, title }) {
  const active = sort.key === colKey;
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className="text-right px-2 py-2">
      <button
        type="button"
        onClick={() => onSort(colKey)}
        title={title || `${label} sütununa göre sırala`}
        className={`ml-auto inline-flex items-center gap-1 uppercase transition-colors hover:text-primary ${active ? 'text-primary' : ''}`}
      >
        {label}
        <Icon className="w-3 h-3" />
      </button>
    </th>
  );
}

export default function ReconciliationTable({
  rows,
  bankDetailsByCompany = {},
  totals,
  formatTL,
  companies = [],
  companyOptions = [],
  selectedCompany = 'all',
  onSelectCompanyFilter,
  onAssignCompany,
  onSelectCell,
}) {
  const [sort, setSort] = useState({ key: null, dir: 'desc' });

  const openDetail = (companyName, type) => {
    if (onSelectCell) onSelectCell({ companyName, type });
  };

  const toggleSort = (key) => {
    setSort(prev => prev.key === key
      ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
      : { key, dir: 'desc' });
  };

  const sortedRows = useMemo(() => {
    const accessor = SORT_ACCESSORS[sort.key];
    if (!accessor) return rows;
    return [...rows].sort((a, b) => (sort.dir === 'asc' ? accessor(a) - accessor(b) : accessor(b) - accessor(a)));
  }, [rows, sort]);

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Şirket Bazlı Mutabakat</h3>
            {onSelectCompanyFilter && companyOptions.length > 0 && (
              <Select value={selectedCompany} onValueChange={onSelectCompanyFilter}>
                <SelectTrigger className="h-8 w-52 text-xs font-medium bg-background">
                  <SelectValue placeholder="Tüm Şirketler" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Şirketler ({companyOptions.length})</SelectItem>
                  {companyOptions.map(name => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <span className="text-[11px] text-muted-foreground">
            Detaylar için değerlere, sıralamak için sütun başlıklarına tıklayın
            {sort.key && (
              <button
                type="button"
                onClick={() => setSort({ key: null, dir: 'desc' })}
                className="ml-2 underline hover:text-primary"
              >
                sıralamayı kaldır
              </button>
            )}
          </span>
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            Seçili dönem için karşılaştırılacak şirket verisi bulunmuyor. Veriler Şirket Komisyon Belgeleri, Program Üretim & Komisyonu ve Banka Hesap Hareketleri sayfalarından otomatik alınır.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="text-xs uppercase text-muted-foreground">
                  <th className="text-left px-2 py-2">Şirket</th>
                  <SortHeader colKey="belge" label="Belge Komisyonu" sort={sort} onSort={toggleSort} />
                  <SortHeader colKey="program" label="Program Komisyonu" sort={sort} onSort={toggleSort} />
                  <SortHeader colKey="diff_program" label="Fark (Belge - Program)" sort={sort} onSort={toggleSort} />
                  <SortHeader colKey="extra" label="Ek Komisyon" sort={sort} onSort={toggleSort} />
                  <SortHeader colKey="banka" label="Banka Tahsilatı" sort={sort} onSort={toggleSort} />
                  <SortHeader colKey="diff_banka" label="Fark (Banka - Belge+Ek)" sort={sort} onSort={toggleSort} />
                  <th className="text-center px-2 py-2">Durum</th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map(row => {
                  const extra = row.extra || 0;
                  const totalBelgeAll = row.belge + extra;
                  const doc = docStatus(row);
                  const bank = bankStatus(row, totalBelgeAll);
                  const progBank = programBankStatus(row);
                  const DocIcon = doc.icon;
                  const BankIcon = bank.icon;
                  const ProgBankIcon = progBank.icon;
                  const diffProgram = row.belge - row.program;
                  const diffBanka = row.banka - totalBelgeAll;
                  const diffProgramBanka = (row.banka || 0) - row.program;
                  const payments = bankDetailsByCompany[row.name] || [];
                  return (
                    <tr key={row.name} className="hover:bg-muted/20">
                      <td className="px-2 py-2 font-semibold text-foreground">
                        <div className="flex items-center gap-2">
                          <TooltipProvider delayDuration={120}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() => openDetail(row.name, 'company')}
                                  className="text-left hover:text-primary hover:underline cursor-pointer transition-colors"
                                >
                                  {row.name}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent
                                side="right"
                                align="start"
                                className="max-w-[300px] whitespace-normal bg-popover text-popover-foreground border border-border shadow-lg px-3 py-2"
                              >
                                <p className="text-[11px] font-bold uppercase tracking-wide">Banka Ödemeleri</p>
                                {payments.length === 0 ? (
                                  <p className="mt-1 text-[11px] text-muted-foreground">Bu dönem banka ödemesi yok</p>
                                ) : (
                                  <div className="mt-1.5 space-y-1.5">
                                    {payments.slice(0, 6).map((p, i) => (
                                      <div key={`${p.source}-${p.date}-${i}`} className="text-[11px] leading-tight">
                                        <div className="flex items-center justify-between gap-3">
                                          <span className="font-semibold text-primary">{p.source}</span>
                                          <span className="tabular-nums font-semibold">{formatTL(p.amount)}</span>
                                        </div>
                                        <div className="text-muted-foreground">{p.dateLabel}</div>
                                      </div>
                                    ))}
                                    {payments.length > 6 && (
                                      <div className="text-[10px] text-muted-foreground">+{payments.length - 6} ödeme daha</div>
                                    )}
                                  </div>
                                )}
                                <div className="mt-1.5 border-t border-border pt-1.5 text-[10px] text-muted-foreground">
                                  Toplam: {formatTL(row.banka)}
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                          {!row.companyId && onAssignCompany && companies.length > 0 && (
                            <Select onValueChange={(companyId) => onAssignCompany(row.name, companyId)}>
                              <SelectTrigger className="h-7 w-40 text-xs font-normal">
                                <SelectValue placeholder="Şirket seç..." />
                              </SelectTrigger>
                              <SelectContent>
                                {companies.map(c => (
                                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </td>
                      <td
                        onClick={() => openDetail(row.name, 'belge')}
                        className="px-2 py-2 text-right tabular-nums font-medium cursor-pointer hover:bg-primary/10 hover:underline transition-colors"
                        title={`${row.name} - Belge Komisyonu detayını aç`}
                      >
                        {formatTL(row.belge)}
                      </td>
                      <td
                        onClick={() => openDetail(row.name, 'program')}
                        className="px-2 py-2 text-right tabular-nums font-medium cursor-pointer hover:bg-primary/10 hover:underline transition-colors"
                        title={`${row.name} - Program Komisyonu detayını aç (banka tahsilatı şirket kuralına göre)`}
                      >
                        {formatTL(row.program)}
                      </td>
                      <td
                        onClick={() => openDetail(row.name, 'diff_program')}
                        className={`px-2 py-2 text-right tabular-nums font-semibold cursor-pointer hover:bg-primary/10 hover:underline transition-colors ${Math.abs(diffProgram) > tolerance(row.belge) ? 'text-red-600' : 'text-emerald-600'}`}
                        title={`${row.name} - Belge ve Program karşılaştırma detayını aç`}
                      >
                        {formatTL(diffProgram)}
                      </td>
                      <td
                        onClick={() => extra !== 0 && openDetail(row.name, 'ek_komisyon')}
                        className={`px-2 py-2 text-right tabular-nums font-medium transition-colors ${extra !== 0 ? 'text-amber-700 cursor-pointer hover:bg-primary/10 hover:underline' : 'text-muted-foreground/50'}`}
                        title={extra !== 0 ? `${row.name} - Ek Komisyon detayını aç` : undefined}
                      >
                        {extra !== 0 ? formatTL(extra) : '-'}
                      </td>
                      <td
                        onClick={() => openDetail(row.name, 'banka')}
                        className="px-2 py-2 text-right tabular-nums font-medium cursor-pointer hover:bg-primary/10 hover:underline transition-colors"
                        title={`${row.name} - Banka Tahsilatı detayını aç`}
                      >
                        {formatTL(row.banka)}
                      </td>
                      <td
                        onClick={() => openDetail(row.name, 'diff_banka')}
                        className={`px-2 py-2 text-right tabular-nums font-semibold cursor-pointer hover:bg-primary/10 hover:underline transition-colors ${diffBanka < -tolerance(totalBelgeAll) ? 'text-red-600' : 'text-emerald-600'}`}
                        title={`${row.name} - Banka ve Toplam Belge karşılaştırma detayını aç`}
                      >
                        {formatTL(diffBanka)}
                      </td>
                      <td
                        onClick={() => openDetail(row.name, 'company')}
                        className="px-2 py-2 text-center cursor-pointer hover:bg-primary/10 transition-colors"
                      >
                        <div className="flex flex-col items-start gap-0.5">
                          <span
                            title={`${row.name} - Belge ↔ Program: ${doc.label.replace('B/P ', '')} • Fark: ${formatTL(diffProgram)}`}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${doc.className}`}
                          >
                            <DocIcon className="w-3 h-3" /> {doc.label}
                            {Math.abs(diffProgram) > tolerance(row.belge) && (
                              <span className="font-normal text-muted-foreground tabular-nums">({formatTL(diffProgram)})</span>
                            )}
                          </span>
                          <span
                            title={`${row.name} - Banka ↔ Belge+Ek: ${bank.label.replace('Banka ', '')} • Fark: ${formatTL(diffBanka)}`}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${bank.className}`}
                          >
                            <BankIcon className="w-3 h-3" /> {bank.label}
                            {Math.abs(diffBanka) > tolerance(totalBelgeAll) && (
                              <span className="font-normal text-muted-foreground tabular-nums">({formatTL(diffBanka)})</span>
                            )}
                          </span>
                          <span
                            title={`${row.name} - Program ↔ Banka (şirket kuralı): ${progBank.label.replace('Program ', '')} • Fark: ${formatTL(diffProgramBanka)}`}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${progBank.className}`}
                          >
                            <ProgBankIcon className="w-3 h-3" /> {progBank.label}
                            {Math.abs(diffProgramBanka) > tolerance(row.program) && (
                              <span className="font-normal text-muted-foreground tabular-nums">({formatTL(diffProgramBanka)})</span>
                            )}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold text-foreground">
                  <td
                    onClick={() => openDetail(null, 'company')}
                    className="px-2 py-2 cursor-pointer hover:text-primary hover:underline"
                  >
                    TOPLAM ({rows.length} şirket)
                  </td>
                  <td
                    onClick={() => openDetail(null, 'belge')}
                    className="px-2 py-2 text-right tabular-nums cursor-pointer hover:bg-primary/10 hover:underline"
                  >
                    {formatTL(totals.belge)}
                  </td>
                  <td
                    onClick={() => openDetail(null, 'program')}
                    className="px-2 py-2 text-right tabular-nums cursor-pointer hover:bg-primary/10 hover:underline"
                  >
                    {formatTL(totals.program)}
                  </td>
                  <td
                    onClick={() => openDetail(null, 'diff_program')}
                    className="px-2 py-2 text-right tabular-nums cursor-pointer hover:bg-primary/10 hover:underline"
                  >
                    {formatTL(totals.belge - totals.program)}
                  </td>
                  <td
                    onClick={() => (totals.extra || 0) !== 0 && openDetail(null, 'ek_komisyon')}
                    className="px-2 py-2 text-right tabular-nums text-amber-700 cursor-pointer hover:bg-primary/10 hover:underline"
                  >
                    {(totals.extra || 0) !== 0 ? formatTL(totals.extra) : '-'}
                  </td>
                  <td
                    onClick={() => openDetail(null, 'banka')}
                    className="px-2 py-2 text-right tabular-nums cursor-pointer hover:bg-primary/10 hover:underline"
                  >
                    {formatTL(totals.banka)}
                  </td>
                  <td
                    onClick={() => openDetail(null, 'diff_banka')}
                    className={`px-2 py-2 text-right tabular-nums cursor-pointer hover:bg-primary/10 hover:underline ${(totals.banka - (totals.belge + (totals.extra || 0))) < -1 ? 'text-red-600' : 'text-emerald-600'}`}
                  >
                    {formatTL(totals.banka - (totals.belge + (totals.extra || 0)))}
                  </td>
                  <td className="px-2 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}