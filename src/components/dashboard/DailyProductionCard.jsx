import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { FileText, TrendingUp, Loader2 } from 'lucide-react';
import { getRecordDateObj } from '@/lib/utils';
import BranchTypeCard from '@/components/dashboard/BranchTypeCard';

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

// Sayfanın en üstünde yer alan kart: günün toplam poliçe/prim özeti + branş (ana tür) bazlı dökümü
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

  if (loading) {
    return (
      <Card className="border border-border shadow-sm">
        <CardContent className="flex items-center justify-center h-32">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const dailyUrl = `/policies?datePreset=today&startDate=${todayStr}&endDate=${todayStr}&dateField=tanzim`;

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Günlük Üretim</h3>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div
            className="rounded-xl border border-border bg-card p-4 flex items-start justify-between cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate(dailyUrl)}
          >
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Poliçe</p>
              <div className="text-2xl font-extrabold text-foreground mt-1 tabular-nums">
                {mask(stats.total.toLocaleString('tr-TR'))}
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-primary" />
            </div>
          </div>

          <div
            className="rounded-xl border border-border bg-card p-4 flex items-start justify-between cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => navigate(dailyUrl)}
          >
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Prim</p>
              <div className="text-xl font-extrabold text-primary mt-1 tabular-nums">{mask(formatPrim(stats.prim))}</div>
            </div>
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-primary" />
            </div>
          </div>
        </div>

        {stats.types.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Branş Bazlı</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {stats.types.map(t => (
                <BranchTypeCard key={t.name} type={t} mask={mask} formatPrim={formatPrim} />
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}