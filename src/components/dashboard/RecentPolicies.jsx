import { useMemo, useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Sparkles, FileText } from 'lucide-react';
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

  const recentRecords = records;

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    
    const p = {};
    new Intl.DateTimeFormat('tr-TR', { 
      timeZone: 'Europe/Istanbul', 
      day: '2-digit', 
      month: '2-digit', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit', 
      hour12: false 
    }).formatToParts(d).forEach(part => p[part.type] = part.value);
    
    const nowP = {};
    new Intl.DateTimeFormat('tr-TR', { 
      timeZone: 'Europe/Istanbul', 
      day: '2-digit', 
      month: '2-digit', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit', 
      hour12: false 
    }).formatToParts(new Date()).forEach(part => nowP[part.type] = part.value);
    
    const istanbulMs = new Date(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`).getTime();
    const nowMs = new Date(`${nowP.year}-${nowP.month}-${nowP.day}T${nowP.hour}:${nowP.minute}`).getTime();
    
    const diffMs = nowMs - istanbulMs;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHour = Math.floor(diffMs / 3600000);
    const diffDay = Math.floor(diffMs / 86400000);

    if (diffMin < 1) return 'Az önce';
    if (diffMin < 60) return `${diffMin} dk önce`;
    if (diffHour < 24) return `${diffHour} saat önce`;
    if (diffDay < 7) return `${diffDay} gün önce`;

    return `${p.day}.${p.month}.${p.year}`;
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
            {/* Mobil kart görünümü */}
            <div className="md:hidden divide-y divide-border/40">
              {recentRecords.map(r => {
                const status = statusConfig[r.extraction_status] || statusConfig.pending;
                const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
                return (
                  <div key={r.id} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className="truncate text-xs text-muted-foreground">{r.file_name || 'Adsız'}</span>
                      </div>
                      <Badge variant="outline" className={`text-[10px] px-2 py-0.5 shrink-0 ${status.className}`}>
                        {status.label}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs space-y-0.5">
                        <span className="font-medium">{r.branch_name || '-'}</span>
                        <span className="text-muted-foreground"> · {r.company_name || '-'}</span>
                        {r.policy_type_name && (
                          <span className="text-muted-foreground"> · {(getDashboardTypeName ? getDashboardTypeName(r.policy_type_name) : null) || r.policy_type_name}</span>
                        )}
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        {prim !== 0 && (
                          <p className={`text-xs font-bold tabular-nums ${prim < 0 ? 'text-red-600' : 'text-primary'}`}>
                            {mask(formatPrim(prim))}
                          </p>
                        )}
                        <p className="text-[10px] text-muted-foreground">{formatDate(r.created_date)}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop tablo görünümü */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-border">
                    <th className="text-left py-3 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Dosya</th>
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
                          </div>
                        </td>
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