import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { FileText, TrendingUp, Loader2 } from 'lucide-react';

export default function ProductionSummaryCards({ records, getPrimTRY, formatPrim, mask, loading }) {
  const navigate = useNavigate();
  // İstanbul timezone'una göre bugünün tarihini al
  const getIstanbulDateParts = (date) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    const [y, m, d] = parts.split('-').map(Number);
    return { year: y, month: m - 1, day: d, str: parts };
  };

  const istanbulToday = getIstanbulDateParts(new Date());
  const todayStr = istanbulToday.str;
  const currentMonth = istanbulToday.month;
  const currentYear = istanbulToday.year;

  const getRecordDateStr = (r) => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    // dateStr "YYYY-MM-DD" formatında — doğrudan string olarak karşılaştır
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return { year: parseInt(match[1]), month: parseInt(match[2]) - 1, day: parseInt(match[3]), str: `${match[1]}-${match[2]}-${match[3]}` };
  };

  const stats = useMemo(() => {
    const daily = { total: 0, prim: 0 };
    const monthly = { total: 0, prim: 0 };
    const yearly = { total: 0, prim: 0 };

    console.log('[ProductionSummary] todayStr:', todayStr, 'currentMonth:', currentMonth, 'currentYear:', currentYear, 'totalRecords:', records.length);

    records.forEach(r => {
      const d = getRecordDateStr(r);
      if (!d) return;

      const isToday = d.str === todayStr;
      const isMonth = d.year === currentYear && d.month === currentMonth;
      const isYear = d.year === currentYear;
      const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;

      if (isToday) { daily.total++; daily.prim += prim; }
      if (isMonth) { monthly.total++; monthly.prim += prim; }
      if (isYear) { yearly.total++; yearly.prim += prim; }
    });

    console.log('[ProductionSummary] daily:', daily.total, 'monthly:', monthly.total, 'yearly:', yearly.total);

    return { daily, monthly, yearly };
  }, [records, todayStr, currentMonth, currentYear]);

  const getTodayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

  const getDateParams = (period) => {
    const todayStr = getTodayStr();
    const [y, m] = todayStr.split('-').map(Number);
    if (period === 'daily') {
      return `?datePreset=today&startDate=${todayStr}&endDate=${todayStr}&dateField=tanzim`;
    }
    if (period === 'monthly') {
      const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
      return `?datePreset=custom&startDate=${monthStart}&endDate=${todayStr}&dateField=tanzim`;
    }
    if (period === 'yearly') {
      return `?datePreset=custom&startDate=${y}-01-01&endDate=${todayStr}&dateField=tanzim`;
    }
    return '';
  };

  const periods = [
    { label: 'Günlük Üretim', data: stats.daily, period: 'daily' },
    { label: 'Aylık Üretim', data: stats.monthly, period: 'monthly' },
    { label: 'Yıllık Üretim', data: stats.yearly, period: 'yearly' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-24">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {periods.map(({ label, data, period }) => (
        <div key={label}>
          <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider mb-2">{label}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Card className="border-0 shadow-sm overflow-hidden cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/policies${getDateParams(period)}`)}>
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-blue-600" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Poliçe</p>
                    <div className="text-2xl font-extrabold text-foreground mt-1 tabular-nums">{mask(data.total.toLocaleString('tr-TR'))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center">
                    <FileText className="w-4 h-4 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm overflow-hidden cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/policies${getDateParams(period)}`)}>
              <CardContent className="p-4 relative">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-indigo-500" />
                <div className="flex items-start justify-between pt-1">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Prim</p>
                    <div className="text-xl font-extrabold text-primary mt-1 tabular-nums">{mask(formatPrim(data.prim))}</div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
                    <TrendingUp className="w-4 h-4 text-primary" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ))}
    </div>
  );
}