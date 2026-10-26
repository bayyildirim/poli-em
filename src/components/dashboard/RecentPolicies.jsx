import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Sparkles, FileText } from 'lucide-react';

export default function RecentPolicies({ records = [], formatPrim, mask, loading, getPrimTRY, getDashboardTypeName }) {
  // En son eklenen 15 kaydı göster (Dashboard'tan gelen, kullanıcı şubesine göre filtrelenmiş kayıtlardan).
  // Tarih filtresi kaldırıldı — kayıtlar durum değişince veya gün dönünce aniden kaybolmasın.
  const recentRecords = useMemo(() => {
    return records
      .filter(r => r.created_date)
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date))
      .slice(0, 15);
  }, [records]);

  // Klasör adını göster; POLİTASİS klasörleri için bir üst klasörü de (ay) ekle
  const getFolderDisplay = (r) => {
    if (!r.folder_path) return '';
    const segs = r.folder_path.split(/[/\\]/).filter(Boolean);
    const last = segs[segs.length - 1] || '';
    if (!last) return '';
    const isPolitasis = last.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase().includes('POLITASIS');
    let parent = segs.length >= 2 ? segs[segs.length - 2] : '';
    // POLİTASİS kayıtlarında üst klasör (ay) kaydedilmemişse dosya adındaki NNN-GG-AA deseninden türet
    if (isPolitasis && !parent) {
      const MONTHS = ['', 'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
      const m = String(r.file_name || '').match(/^\d+[-.]\d{1,2}[-.](\d{1,2})/);
      if (m) { const mo = parseInt(m[1], 10); if (mo >= 1 && mo <= 12) parent = MONTHS[mo]; }
    }
    const display = isPolitasis && parent ? `${parent}/${last}` : last;
    return display.toLocaleUpperCase('tr-TR');
  };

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
    completed: { label: 'Ok', className: 'bg-emerald-500/15 text-emerald-400 border-emerald-400/30' },
    processing: { label: 'İşleniyor', className: 'bg-blue-500/15 text-blue-400 border-blue-400/30' },
    pending: { label: 'Bekliyor', className: 'bg-amber-500/15 text-amber-400 border-amber-400/30' },
    pending_template: { label: 'Bek', className: 'bg-orange-500/15 text-orange-400 border-orange-400/30' },
    failed: { label: 'Hatalı', className: 'bg-red-500/15 text-red-400 border-red-400/30' },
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

                      {/* Şube & Şirket */}
                      <div className="space-y-1">
                        <p className="text-base font-medium text-foreground">
                          {r.branch_name || '-'}
                          <span className="text-muted-foreground font-normal"> · {r.folder_path || '-'}</span>
                          <span className="text-muted-foreground font-normal"> · {r.company_name || '-'}</span>
                        </p>
                        {r.policy_type_name && (
                          <p className="text-sm text-muted-foreground">
                            {((getDashboardTypeName ? getDashboardTypeName(r.policy_type_name, r) : null) || r.policy_type_name).toLocaleUpperCase('tr-TR')}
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
                  <tr className="bg-muted/40">
                    <th className="text-left py-3 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider min-w-[420px]">Dosya</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şube</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Klasör</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şirket</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Tür</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Poliçe/Zeyil</th>
                    <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Zeyil Türü</th>
                    <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Prim</th>
                    <th className="text-center py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Durum</th>
                    <th className="text-right py-3 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Eklenme</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRecords.map(r => {
                    const status = statusConfig[r.extraction_status] || statusConfig.pending;
                    const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
                    return (
                      <tr key={r.id} className="hover:bg-muted/40 transition-colors">
                        <td className="py-2.5 px-5 min-w-[420px]">
                          <div className="flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="truncate text-foreground text-xs" title={r.file_name}>{r.file_name || 'Adsız'}</span>
                            {(() => {
                              const display = getFolderDisplay(r);
                              return display ? <span className="text-[10px] font-medium text-primary/70 shrink-0" title={r.folder_path}>· {display}</span> : null;
                            })()}
                            {r.branch_name && <span className="text-[10px] font-semibold text-primary shrink-0">({r.branch_name})</span>}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-medium text-xs text-foreground">{r.branch_name || '-'}</td>
                        <td className="py-2.5 px-4 text-xs text-muted-foreground max-w-[120px] truncate" title={r.folder_path || ''}>{r.folder_path || '-'}</td>
                        <td className="py-2.5 px-4 text-xs text-foreground/80">{r.company_name || '-'}</td>
                        <td className="py-2.5 px-4 text-xs font-medium text-foreground">{((getDashboardTypeName ? getDashboardTypeName(r.policy_type_name, r) : null) || r.policy_type_name || '-').toLocaleUpperCase('tr-TR')}</td>
                        <td className="py-2.5 px-4 text-xs text-muted-foreground max-w-[120px] truncate" title={r.document_type || r.extracted_data?.police_zeyil_adi || ''}>{r.document_type || r.extracted_data?.police_zeyil_adi || '-'}</td>
                        <td className="py-2.5 px-4 text-xs text-muted-foreground max-w-[120px] truncate" title={r.zeyil_type || ''}>
                          {r.zeyil_type === 'plus' ? 'Artı Primli' : r.zeyil_type === 'minus' ? 'Eksi Primli' : r.zeyil_type === 'zero' ? 'Pirimsiz' : r.zeyil_type || '-'}
                        </td>
                        <td className={`py-2.5 px-4 text-right tabular-nums text-xs font-bold ${prim < 0 ? 'text-red-500' : 'text-foreground'}`}>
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