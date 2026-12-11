import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { getRecordDateObj } from '@/lib/utils';

export default function ProductionSummaryCards({ records, getPrimTRY, formatPrim, mask, loading }) {
  const navigate = useNavigate();
  // İstanbul timezone'una göre bugünün tarihini al
  const getIstanbulDateParts = (date) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    const [y, m, d] = parts.split('-').map(Number);
    return { year: y, month: m - 1, day: d, str: parts };
  };

  const istanbulToday = getIstanbulDateParts(new Date());
  const currentMonth = istanbulToday.month;
  const currentYear = istanbulToday.year;

  const getRecordDateStr = (r) => {
    const d = getRecordDateObj(r);
    if (!d) return null;
    const year = d.getFullYear();
    const month = d.getMonth();
    const day = d.getDate();
    const str = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { year, month, day, str };
  };

  const stats = useMemo(() => {
    const monthly = { total: 0, prim: 0 };
    const yearly = { total: 0, prim: 0 };

    records.forEach(r => {
      const d = getRecordDateStr(r);
      if (!d || d.year !== currentYear) return;

      const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;

      if (d.month === currentMonth) { monthly.total++; monthly.prim += prim; }
      yearly.total++;
      yearly.prim += prim;
    });

    return { monthly, yearly };
  }, [records, currentMonth, currentYear]);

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

  const cards = [
    { label: 'Aylık Üretim — Toplam Poliçe', value: mask(stats.monthly.total.toLocaleString('tr-TR')), period: 'monthly' },
    { label: 'Aylık Üretim — Toplam Prim', value: mask(formatPrim(stats.monthly.prim)), period: 'monthly' },
    { label: 'Yıllık Üretim — Toplam Poliçe', value: mask(stats.yearly.total.toLocaleString('tr-TR')), period: 'yearly' },
    { label: 'Yıllık Üretim — Toplam Prim', value: mask(formatPrim(stats.yearly.prim)), period: 'yearly' },
  ];

  if (loading) {
    return (
      <div className="sv-g4">
        {cards.map(card => (
          <div key={card.label} className="sv-mini" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 96 }}>
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: '#FF7A59' }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="sv-g4 sv-a sv-d6">
      {cards.map(card => (
        <div
          key={card.label}
          className="sv-mini"
          style={{ cursor: 'pointer' }}
          onClick={() => navigate(`/policies${getDateParams(card.period)}`)}
        >
          <div className="sv-lbl">{card.label}</div>
          <div className="sv-num">{card.value}</div>
        </div>
      ))}
    </div>
  );
}