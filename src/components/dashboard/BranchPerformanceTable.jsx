import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Loader2, TrendingUp, TrendingDown, Minus, Trophy, Medal } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, Legend } from 'recharts';

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const BRANCH_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'];

const getRecordDate = (r) => {
  const data = r.extracted_data || {};
  const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
};

const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

export default function BranchPerformanceTable({ records, branches, loading, getPrimTRY, hideNumbers }) {
  const mask = (val) => hideNumbers ? '•••••' : val;
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [viewMode, setViewMode] = useState('monthly'); // monthly | comparison

  const availableYears = useMemo(() => {
    const years = new Set();
    records.forEach(r => {
      const d = getRecordDate(r);
      if (d) years.add(d.getFullYear());
    });
    if (years.size === 0) years.add(currentYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [records]);

  const completedRecords = useMemo(() =>
    records.filter(r => r.extraction_status === 'completed'),
    [records]
  );

  // Branch → Month → Prim & Count
  const branchMonthlyData = useMemo(() => {
    const map = {};
    branches.forEach(b => {
      map[b.id] = { name: b.name, months: {} };
      for (let m = 0; m < 12; m++) map[b.id].months[m] = { prim: 0, count: 0 };
    });

    completedRecords.forEach(r => {
      const d = getRecordDate(r);
      if (!d || d.getFullYear() !== Number(selectedYear)) return;
      const branchId = r.branch_id;
      if (!map[branchId]) return;
      map[branchId].months[d.getMonth()].prim += getPrimTRY(r);
      map[branchId].months[d.getMonth()].count += 1;
    });

    return map;
  }, [completedRecords, branches, selectedYear, getPrimTRY]);

  // Monthly table rows
  const tableData = useMemo(() => {
    return branches.map((b, idx) => {
      const data = branchMonthlyData[b.id];
      if (!data) return null;
      const monthValues = Object.values(data.months);
      const yearTotal = monthValues.reduce((s, m) => s + m.prim, 0);
      const yearCount = monthValues.reduce((s, m) => s + m.count, 0);
      const activeMonths = monthValues.filter(m => m.prim > 0).length;
      const avgMonthly = activeMonths > 0 ? yearTotal / activeMonths : 0;

      return {
        id: b.id,
        name: data.name,
        months: data.months,
        yearTotal,
        yearCount,
        avgMonthly,
        color: BRANCH_COLORS[idx % BRANCH_COLORS.length],
      };
    }).filter(Boolean).sort((a, b) => b.yearTotal - a.yearTotal);
  }, [branches, branchMonthlyData]);

  // Grand totals per month
  const monthTotals = useMemo(() => {
    const totals = {};
    for (let m = 0; m < 12; m++) totals[m] = { prim: 0, count: 0 };
    tableData.forEach(row => {
      Object.entries(row.months).forEach(([m, v]) => {
        totals[m].prim += v.prim;
        totals[m].count += v.count;
      });
    });
    return totals;
  }, [tableData]);

  const grandTotal = useMemo(() =>
    tableData.reduce((s, r) => s + r.yearTotal, 0),
    [tableData]
  );

  // Chart data: months as X, each branch as a bar
  const chartData = useMemo(() => {
    return Array.from({ length: 12 }, (_, m) => {
      const entry = { name: MONTHS_TR[m].substring(0, 3) };
      tableData.forEach(row => {
        entry[row.name] = row.months[m].prim;
      });
      return entry;
    });
  }, [tableData]);

  // Branch ranking
  const rankings = useMemo(() => {
    return tableData.map((row, idx) => ({
      ...row,
      rank: idx + 1,
      share: grandTotal > 0 ? (row.yearTotal / grandTotal) * 100 : 0,
    }));
  }, [tableData, grandTotal]);

  // Month-over-month growth for each branch
  const getGrowth = (row, month) => {
    if (month === 0) return null;
    const prev = row.months[month - 1].prim;
    const curr = row.months[month].prim;
    if (prev === 0 && curr === 0) return null;
    if (prev === 0) return 100;
    return ((curr - prev) / prev) * 100;
  };

  const currentMonth = new Date().getMonth();

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="text-lg font-bold tracking-tight">Şube Performans Analizi</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">Aylık ve yıllık bazda şube karşılaştırması</p>
          </div>
          <div className="flex gap-2">
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableYears.map(y => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={viewMode} onValueChange={setViewMode}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Aylık Detay</SelectItem>
                <SelectItem value="comparison">Karşılaştırma</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
      </Card>

      {/* Ranking Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {rankings.slice(0, 3).map((row, idx) => (
          <Card key={row.id} className="border-0 shadow-sm overflow-hidden">
            <CardContent className="p-5 relative">
              <div className="absolute top-0 left-0 w-full h-1" style={{ background: row.color }} />
              <div className="flex items-start justify-between pt-1">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    {idx === 0 ? <Trophy className="w-5 h-5 text-amber-500" /> : <Medal className="w-5 h-5 text-muted-foreground" />}
                    <span className="text-xs font-bold text-muted-foreground uppercase">#{row.rank} Sıra</span>
                  </div>
                  <p className="font-bold text-foreground">{row.name}</p>
                  <p className="text-xl font-extrabold mt-1 tabular-nums" style={{ color: row.color }}>
                    {mask(formatPrim(row.yearTotal))}
                  </p>
                </div>
                <div className="text-right">
                  <Badge variant="secondary" className="text-xs">{mask('%' + row.share.toFixed(1))}</Badge>
                  <p className="text-xs text-muted-foreground mt-2">{mask(row.yearCount + ' poliçe')}</p>
                  <p className="text-xs text-muted-foreground">Ort: {mask(formatPrim(row.avgMonthly) + '/ay')}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Chart */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">Aylık Şube Üretim Grafiği — {selectedYear}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center h-48"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => {
                  if (hideNumbers) return '•••';
                  if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M ₺';
                  if (v >= 1000) return (v / 1000).toFixed(0) + 'K ₺';
                  return v + ' ₺';
                }} />
                <Tooltip formatter={(v) => hideNumbers ? '•••••' : formatPrim(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {tableData.map((row) => (
                  <Bar key={row.id} dataKey={row.name} fill={row.color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Detailed Table */}
      {viewMode === 'monthly' ? (
        <MonthlyTable tableData={tableData} monthTotals={monthTotals} grandTotal={grandTotal} loading={loading} getGrowth={getGrowth} currentMonth={currentMonth} selectedYear={selectedYear} currentYear={currentYear} hideNumbers={hideNumbers} />
      ) : (
        <ComparisonTable rankings={rankings} grandTotal={grandTotal} loading={loading} hideNumbers={hideNumbers} />
      )}
    </div>
  );
}

function MonthlyTable({ tableData, monthTotals, grandTotal, loading, getGrowth, currentMonth, selectedYear, currentYear, hideNumbers }) {
  const mask = (val) => hideNumbers ? '•••••' : val;
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">Aylık Prim Detayı — {selectedYear}</CardTitle>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="border-b-2 border-border">
                <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider sticky left-0 bg-card z-10">Şube</th>
                {MONTHS_TR.map((m, i) => (
                  <th key={i} className={`text-right py-3 px-3 text-xs font-bold text-muted-foreground uppercase tracking-wider ${Number(selectedYear) === currentYear && i === currentMonth ? 'bg-primary/5' : ''}`}>
                    {m.substring(0, 3)}
                  </th>
                ))}
                <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider bg-muted/30">Yıllık</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr><td colSpan={14} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
              ) : tableData.length === 0 ? (
                <tr><td colSpan={14} className="py-12 text-center text-muted-foreground">Veri bulunamadı</td></tr>
              ) : tableData.map((row) => (
                <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                  <td className="py-3 px-4 font-semibold whitespace-nowrap sticky left-0 bg-card z-10">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: row.color }} />
                      {row.name}
                    </div>
                  </td>
                  {Array.from({ length: 12 }, (_, m) => {
                    const val = row.months[m].prim;
                    const growth = getGrowth(row, m);
                    const isCurrentMonth = Number(selectedYear) === currentYear && m === currentMonth;
                    return (
                      <td key={m} className={`py-3 px-3 text-right tabular-nums ${isCurrentMonth ? 'bg-primary/5' : ''}`}>
                        <div className="text-xs font-medium">{val > 0 ? mask(formatPrim(val)) : <span className="text-muted-foreground/40">—</span>}</div>
                        {growth !== null && val > 0 && !hideNumbers && (
                          <div className={`text-[10px] flex items-center justify-end gap-0.5 mt-0.5 ${growth > 0 ? 'text-emerald-600' : growth < 0 ? 'text-red-500' : 'text-muted-foreground'}`}>
                            {growth > 0 ? <TrendingUp className="w-3 h-3" /> : growth < 0 ? <TrendingDown className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                            {growth > 0 ? '+' : ''}{growth.toFixed(0)}%
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-3 px-4 text-right font-bold tabular-nums bg-muted/30" style={{ color: row.color }}>
                    {mask(formatPrim(row.yearTotal))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/30">
                <td className="py-3.5 px-4 font-extrabold text-sm sticky left-0 bg-muted/30 z-10">Toplam</td>
                {Array.from({ length: 12 }, (_, m) => (
                  <td key={m} className="py-3.5 px-3 text-right font-bold tabular-nums text-xs">
                    {monthTotals[m].prim > 0 ? mask(formatPrim(monthTotals[m].prim)) : '—'}
                  </td>
                ))}
                <td className="py-3.5 px-4 text-right font-extrabold tabular-nums text-primary">
                  {mask(formatPrim(grandTotal))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function ComparisonTable({ rankings, grandTotal, loading, hideNumbers }) {
  const mask = (val) => hideNumbers ? '•••••' : val;
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">Şube Karşılaştırması</CardTitle>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th className="text-center py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider w-16">#</th>
                <th className="text-left py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şube</th>
                <th className="text-right py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Poliçe</th>
                <th className="text-right py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Yıllık Prim</th>
                <th className="text-right py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Ort. Aylık</th>
                <th className="text-right py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Pay</th>
                <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider w-44">Dağılım</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr><td colSpan={7} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
              ) : rankings.map((row) => (
                <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                  <td className="py-3.5 px-4 text-center">
                    {row.rank <= 3 ? (
                      <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                        row.rank === 1 ? 'bg-amber-100 text-amber-700' :
                        row.rank === 2 ? 'bg-slate-100 text-slate-600' :
                        'bg-orange-100 text-orange-700'
                      }`}>{row.rank}</span>
                    ) : (
                      <span className="text-muted-foreground font-medium">{row.rank}</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: row.color }} />
                      <span className="font-semibold">{row.name}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-medium tabular-nums">{mask(row.yearCount.toLocaleString('tr-TR'))}</td>
                  <td className="py-3.5 px-4 text-right font-bold tabular-nums" style={{ color: row.color }}>{mask(formatPrim(row.yearTotal))}</td>
                  <td className="py-3.5 px-4 text-right tabular-nums text-muted-foreground">{mask(formatPrim(row.avgMonthly))}</td>
                  <td className="py-3.5 px-4 text-right">
                    <span className={`font-bold tabular-nums ${row.share >= 25 ? 'text-emerald-600' : row.share >= 15 ? 'text-blue-600' : 'text-muted-foreground'}`}>
                      {mask('%' + row.share.toFixed(1))}
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-3 rounded-full bg-muted/60 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(row.share, 100)}%`, background: row.color }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/30">
                <td colSpan={2} className="py-4 px-4 font-extrabold text-sm">Genel Toplam</td>
                <td className="py-4 px-4 text-right font-extrabold tabular-nums">{mask(rankings.reduce((s, r) => s + r.yearCount, 0).toLocaleString('tr-TR'))}</td>
                <td className="py-4 px-4 text-right font-extrabold tabular-nums text-primary">{mask(formatPrim(grandTotal))}</td>
                <td className="py-4 px-4 text-right font-extrabold tabular-nums text-muted-foreground">
                  {mask(formatPrim(grandTotal / Math.max(rankings.length, 1)))}
                </td>
                <td className="py-4 px-4 text-right font-extrabold text-primary">{mask('%100')}</td>
                <td className="py-4 px-4"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}