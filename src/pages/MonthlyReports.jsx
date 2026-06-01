import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Loader2, BarChart3, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import MonthlyCategoryCard from '@/components/reports/MonthlyCategoryCard';
import MonthlySummaryCards from '@/components/reports/MonthlySummaryCards';
import HeaderEditDialog from '@/components/reports/HeaderEditDialog';
import { useReportHeaders } from '@/components/reports/useReportHeaders';

const MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
];

const PRIORITY = ['konut', 'işyeri', 'sağlık', 'kasko', 'dask'];

const priorityRank = (name) => {
  const n = String(name || '').toLocaleLowerCase('tr-TR');
  const idx = PRIORITY.findIndex((p) => n.includes(p));
  return idx === -1 ? PRIORITY.length : idx;
};

const sortCategories = (cats) =>
  [...cats].sort((a, b) => {
    const ra = priorityRank(a.mainCategory);
    const rb = priorityRank(b.mainCategory);
    if (ra !== rb) return ra - rb;
    return (b.totalPremium || 0) - (a.totalPremium || 0);
  });

export default function MonthlyReports() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const { headers, saveHeaders } = useReportHeaders();

  const handleSaveHeaders = async (newHeaders) => {
    await saveHeaders(newHeaders);
    toast.success('Tablo başlıkları kaydedildi.');
  };

  const years = [];
  for (let y = now.getFullYear(); y >= now.getFullYear() - 5; y--) years.push(y);

  const fetchStats = async () => {
    setLoading(true);
    setData(null);
    try {
      const res = await base44.functions.invoke('getMonthlyPolicyStats', {
        selectedMonth: month,
        selectedYear: year
      });
      if (res.data.success) {
        setData(sortCategories(res.data.data));
        setTotalRecords(res.data.totalRecords);
        if (res.data.data.length === 0) {
          toast.info('Seçilen ayda kayıt bulunamadı.');
        }
      } else {
        toast.error(res.data.error || 'Veri alınamadı.');
      }
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, year]);

  return (
    <div className="p-3 md:p-6 max-w-7xl mx-auto space-y-4 md:space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <BarChart3 className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-lg md:text-2xl font-bold">Aylık Branş Raporu</h1>
          <p className="text-muted-foreground text-xs md:text-sm">
            Seçtiğiniz ayda ana kategori (branş) ve şirket bazında poliçe adedi ve toplam prim
          </p>
        </div>
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Ay</label>
            <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => (
                  <SelectItem key={i} value={String(i + 1)}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Yıl</label>
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-primary mb-2" />}
          <Button variant="outline" size="sm" className="ml-auto gap-2" onClick={() => setEditOpen(true)}>
            <Pencil className="w-3.5 h-3.5" /> Başlıkları Düzenle
          </Button>
          {data && (
            <Badge variant="secondary">
              {MONTHS[month - 1]} {year} • {totalRecords} kayıt
            </Badge>
          )}
        </CardContent>
      </Card>

      {data && data.length > 0 && (
        <MonthlySummaryCards data={data} />
      )}

      {data && data.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {data.map((cat) => (
            <MonthlyCategoryCard key={cat.mainCategory} category={cat} headers={headers} />
          ))}
        </div>
      )}

      {data && data.length === 0 && !loading && (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-8 text-center text-muted-foreground text-sm">
            Seçilen dönem için kayıt bulunamadı.
          </CardContent>
        </Card>
      )}

      <HeaderEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        headers={headers}
        onSave={handleSaveHeaders}
      />
    </div>
  );
}