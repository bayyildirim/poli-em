import { useMemo, useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Sparkles, FileText, FolderOpen } from 'lucide-react';
import { base44 } from '@/api/base44Client';

const CUTOFF_KEY = 'recentPolicies_cutoff';

export default function RecentPolicies({ formatPrim, mask, loading, getPrimTRY, getDashboardTypeName }) {
  const [records, setRecords] = useState([]);
  const [cutoff, setCutoff] = useState(() => localStorage.getItem(CUTOFF_KEY) || null);
  const [initialLoaded, setInitialLoaded] = useState(false);

  // İlk yüklemede cutoff yoksa mevcut en son kaydın tarihini cutoff yap
  useEffect(() => {
    const init = async () => {
      const allRecords = await base44.entities.PolicyRecord.list('-created_date', 1);
      if (!cutoff && allRecords.length > 0) {
        const newCutoff = allRecords[0].created_date;
        localStorage.setItem(CUTOFF_KEY, newCutoff);
        setCutoff(newCutoff);
      }
      setInitialLoaded(true);
    };
    init();
  }, []);

  // Cutoff sonrası bugünün kayıtlarını yükle
  useEffect(() => {
    if (!initialLoaded || !cutoff) return;
    const load = async () => {
      const all = await base44.entities.PolicyRecord.list('-created_date');
      const today = new Date();
      const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const filtered = all.filter(r => {
        if (!r.created_date) return false;
        const d = new Date(r.created_date);
        const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return dStr === todayStr && r.created_date > cutoff;
      });
      setRecords(filtered);
    };
    load();
  }, [initialLoaded, cutoff]);

  // Real-time subscription
  useEffect(() => {
    if (!cutoff) return;
    const unsubscribe = base44.entities.PolicyRecord.subscribe((event) => {
      if (event.type === 'create' && event.data.created_date > cutoff) {
        setRecords(prev => [event.data, ...prev]);
      } else if (event.type === 'update') {
        setRecords(prev => prev.map(r => r.id === event.id ? { ...r, ...event.data } : r));
      }
    });
    return unsubscribe;
  }, [cutoff]);

  // İptal/Satış (negatif prim) poliçeleri yeni eklenenlerde gösterme
  const recentRecords = records.filter(r => {
    if (r.extraction_status !== 'completed') return true;
    const zeyilAdi = String(r.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
    if (zeyilAdi.includes('iptal') || zeyilAdi.includes('satış') || zeyilAdi.includes('satis')) return false;
    const prim = getPrimTRY(r);
    if (prim < 0) return false;
    return true;
  }).slice(0, 15);

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const isoStr = String(dateStr).includes('Z') ? dateStr : dateStr + 'Z';
    const date = new Date(isoStr);
    if (isNaN(date.getTime())) return '-';
    
    const istanbulTime = new Date(date.getTime() + 3 * 60 * 60 * 1000);
    const day = String(istanbulTime.getUTCDate()).padStart(2, '0');
    const month = String(istanbulTime.getUTCMonth() + 1).padStart(2, '0');
    const year = istanbulTime.getUTCFullYear();
    const hour = String(istanbulTime.getUTCHours()).padStart(2, '0');
    
    return `${day}-${month}-${year} ${hour}:00`;
  };

  const statusConfig = {
    completed: { label: 'Ok', className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    processing: { label: 'İşleniyor', className: 'bg-blue-100 text-blue-700 border-blue-200' },
    pending: { label: 'Bekliyor', className: 'bg-amber-100 text-amber-700 border-amber-200' },
    pending_template: { label: 'Bek', className: 'bg-orange-100 text-orange-700 border-orange-200' },
    failed: { label: 'Hatalı', className: 'bg-red-100 text-red-700 border-red-200' },
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-500" />
          Yeni Eklenen Poliçeler ({recentRecords.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {loading ? (
          <div className="flex items-center justify-center h-32"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : recentRecords.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">Henüz poliçe yok</div>
        ) : (
          <>
            {/* Mobil yatay kayar kart görünümü */}
            <div className="md:hidden overflow-x-auto pb-3 px-4 scrollbar-none" style={{ WebkitOverflowScrolling: 'touch' }}>
              <div className="flex gap-3" style={{ minWidth: 'max-content' }}>
                {recentRecords.map(r => {
                  const status = statusConfig[r.extraction_status] || statusConfig.pending;
                  const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
                  return (
                    <div key={r.id} className="w-[260px] shrink-0 rounded-xl border border-border bg-card p-4 space-y-2.5 shadow-sm">
                      {/* Üst satır: durum + tarih */}
                      <div className="flex items-center justify-between">
                        <Badge variant="outline" className={`text-sm px-2.5 py-1 ${status.className}`}>
                          {status.label}
                        </Badge>
                        <span className="text-sm text-muted-foreground">{formatDate(r.created_date)}</span>
                      </div>

                      {/* Dosya adı */}
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                        <span className="truncate text-base font-semibold text-foreground">{r.file_name || 'Adsız'}</span>
                      </div>

                      {/* Klasör */}
                      {r.folder_path && (
                        <div className="flex items-center gap-1.5">
                          <FolderOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate text-xs text-muted-foreground">{r.folder_path}</span>
                        </div>
                      )}

                      {/* Şube & Şirket */}
                      <div className="space-y-1">
                        <p className="text-base font-medium text-foreground">
                          {r.branch_name || '-'}
                          <span className="text-muted-foreground font-normal"> · {r.company_name || '-'}</span>
                        </p>
                        {r.policy_type_name && (
                          <p className="text-sm text-muted-foreground">
                            {(getDashboardTypeName ? getDashboardTypeName(r.policy_type_name) : null) || r.policy_type_name}
                          </p>
                        )}
                      </div>

                      {/* Prim */}
                      {prim !== 0 && (
                        <p className={`text-lg font-bold tabular-nums ${prim < 0 ? 'text-red-600' : 'text-primary'}`}>
                          {mask(formatPrim(prim))}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desktop tablo görünümü */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-border">
                    <th className="text-left py-3 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Dosya</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Klasör</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şube</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şirket</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Tür</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Poliçe/Zeyil</th>
                    <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Prim</th>
                    <th className="text-center py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Durum</th>
                    <th className="text-right py-3 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Eklenme</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {recentRecords.map(r => {
                    const status = statusConfig[r.extraction_status] || statusConfig.pending;
                    const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
                    return (
                      <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-5 max-w-[180px]">
                          <div className="flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="truncate text-muted-foreground text-xs" title={r.file_name}>{r.file_name || 'Adsız'}</span>
                            {r.branch_name && <span className="text-[10px] font-semibold text-primary shrink-0">({r.branch_name})</span>}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-muted-foreground max-w-[160px] truncate" title={r.folder_path || ''}>{r.folder_path || '-'}</td>
                        <td className="py-2.5 px-4 font-medium text-xs">{r.branch_name || '-'}</td>
                        <td className="py-2.5 px-4 text-xs text-muted-foreground">{r.company_name || '-'}</td>
                        <td className="py-2.5 px-4 text-xs font-medium">{(getDashboardTypeName ? getDashboardTypeName(r.policy_type_name) : null) || r.policy_type_name || '-'}</td>
                        <td className="py-2.5 px-4 text-xs text-muted-foreground max-w-[120px] truncate" title={r.extracted_data?.police_zeyil_adi || ''}>{r.extracted_data?.police_zeyil_adi || '-'}</td>
                        <td className={`py-2.5 px-4 text-right tabular-nums text-xs font-bold ${prim < 0 ? 'text-red-600' : 'text-primary'}`}>
                          {mask(formatPrim(prim))}
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          <Badge variant="outline" className={`text-[10px] px-2 py-0.5 ${status.className}`}>
                            {status.label}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-5 text-right text-xs text-muted-foreground whitespace-nowrap">
                          {formatDate(r.created_date)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}