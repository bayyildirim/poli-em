import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, TrendingUp, Loader2 } from 'lucide-react';
import { getRecordDateObj } from '@/lib/utils';

// Poliçe / Zeyil / İptal sınıflandırması
const classifyRecord = (r) => {
  const text = String(
    `${r.extracted_data?.police_zeyil_adi || ''} ${r.extracted_data?.zeyil_konusu || ''}`
  ).toLocaleLowerCase('tr-TR');
  if (r.document_type === 'Zeyil' && (r.zeyil_type === 'minus' || text.includes('iptal') || text.includes('satış') || text.includes('satis') || text.includes('fesih'))) {
    return 'iptal';
  }
  if (r.document_type === 'Zeyil') return 'zeyil';
  return 'police';
};

// Sayfanın üst bloğu: günün toplam poliçe/prim özeti + branş (ana tür) bazlı dökümü
export default function DailyProductionCard({ records, getPrimTRY, formatPrim, mask, loading, getMainTypeName }) {
  const navigate = useNavigate();

  const stats = useMemo(() => {
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());

    let total = 0;
    let prim = 0;
    const byType = {};

    records.forEach(r => {
      const d = getRecordDateObj(r);
      if (!d) return;
      const str = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (str !== todayStr) return;

      const primVal = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
      total += 1;
      prim += primVal;

      const typeName = getMainTypeName?.(r.policy_type_name, r) || r.policy_type_name || 'Tanımsız';
      if (!byType[typeName]) {
        byType[typeName] = {
          name: typeName,
          police: { count: 0, prim: 0 },
          zeyil: { count: 0, prim: 0 },
          iptal: { count: 0, prim: 0 },
        };
      }
      const bucket = byType[typeName][classifyRecord(r)];
      bucket.count += 1;
      bucket.prim += primVal;
    });

    const types = Object.values(byType)
      .map(t => ({
        ...t,
        prim: t.police.prim + t.zeyil.prim + t.iptal.prim,
        count: t.police.count + t.zeyil.count + t.iptal.count,
      }))
      .sort((a, b) => b.prim - a.prim);

    return { total, prim, types };
  }, [records, getPrimTRY, getMainTypeName]);

  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const dailyUrl = `/policies?datePreset=today&startDate=${todayStr}&endDate=${todayStr}&dateField=tanzim`;

  return (
    <div className="sv-card sv-daily sv-a sv-d2">
      <div className="sv-daily-head">
        <h2>Günlük Üretim</h2>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" style={{ color: '#FF7A59' }} />
        ) : (
          <div className="sv-daily-metrics" onClick={() => navigate(dailyUrl)} role="button" tabIndex={0}>
            <div className="sv-daily-stat">
              <FileText className="h-3.5 w-3.5" style={{ color: '#FF7A59' }} />
              <span className="sv-lbl">Poliçe</span>
              <span className="sv-num">{mask(stats.total.toLocaleString('tr-TR'))}</span>
            </div>
            <span className="sv-daily-sep" />
            <div className="sv-daily-stat">
              <TrendingUp className="h-3.5 w-3.5" style={{ color: '#FF7A59' }} />
              <span className="sv-lbl">Prim</span>
              <span className="sv-num">{mask(formatPrim(stats.prim))}</span>
            </div>
          </div>
        )}
      </div>

      {!loading && stats.types.length > 0 && (
        <div className="sv-chipbar">
          <span className="sv-lbl">Branş:</span>
          {stats.types.map(t => (
            <span
              key={t.name}
              className="sv-chip"
              title={`Poliçe: ${t.police.count} • Zeyil: ${t.zeyil.count} • İptal: ${t.iptal.count}`}
            >
              {t.name} · <b>{mask(formatPrim(t.prim))}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}