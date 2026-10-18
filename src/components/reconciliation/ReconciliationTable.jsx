import { Card, CardContent } from '@/components/ui/card';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

const tolerance = (belge) => Math.max(1, belge * 0.005);

const rowStatus = (row) => {
  if (row.belge <= 0 && row.program <= 0) return { label: 'Veri yok', className: 'text-muted-foreground', icon: AlertTriangle };
  if (row.belge <= 0) return { label: 'Belge eksik', className: 'text-amber-600', icon: AlertTriangle };
  if (row.program <= 0) return { label: 'Programda yok', className: 'text-amber-600', icon: AlertTriangle };
  if (Math.abs(row.belge - row.program) <= tolerance(row.belge)) return { label: 'Uyumlu', className: 'text-emerald-600', icon: CheckCircle2 };
  return { label: 'Fark var', className: 'text-red-600', icon: XCircle };
};

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function ReconciliationTable({ rows, totals, formatTL, companies = [], onAssignCompany }) {
  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Şirket Bazlı Mutabakat</h3>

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
                  <th className="text-right px-2 py-2">Belge Komisyonu</th>
                  <th className="text-right px-2 py-2">Program Komisyonu</th>
                  <th className="text-right px-2 py-2">Fark (Belge - Program)</th>
                  <th className="text-right px-2 py-2">Banka Tahsilatı</th>
                  <th className="text-right px-2 py-2">Fark (Banka - Belge)</th>
                  <th className="text-center px-2 py-2">Durum</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const status = rowStatus(row);
                  const StatusIcon = status.icon;
                  const diffProgram = row.belge - row.program;
                  const diffBanka = row.banka - row.belge;
                  return (
                    <tr key={row.name}>
                      <td className="px-2 py-2 font-semibold text-foreground">
                        <div className="flex items-center gap-2">
                          <span>{row.name}</span>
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
                      <td className="px-2 py-2 text-right tabular-nums font-medium">{formatTL(row.belge)}</td>
                      <td className="px-2 py-2 text-right tabular-nums font-medium">{formatTL(row.program)}</td>
                      <td className={`px-2 py-2 text-right tabular-nums font-semibold ${Math.abs(diffProgram) > tolerance(row.belge) ? 'text-red-600' : 'text-emerald-600'}`}>
                        {formatTL(diffProgram)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums font-medium">{formatTL(row.banka)}</td>
                      <td className={`px-2 py-2 text-right tabular-nums font-semibold ${diffBanka < -tolerance(row.belge) ? 'text-red-600' : 'text-emerald-600'}`}>
                        {formatTL(diffBanka)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold ${status.className}`}>
                          <StatusIcon className="w-3.5 h-3.5" /> {status.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold text-foreground">
                  <td className="px-2 py-2">TOPLAM ({rows.length} şirket)</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatTL(totals.belge)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatTL(totals.program)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatTL(totals.belge - totals.program)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatTL(totals.banka)}</td>
                  <td className={`px-2 py-2 text-right tabular-nums ${(totals.banka - totals.belge) < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatTL(totals.banka - totals.belge)}</td>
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