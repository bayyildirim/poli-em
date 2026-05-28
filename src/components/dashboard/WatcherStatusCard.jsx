import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Wifi, WifiOff, CheckCircle2, AlertTriangle, HardDrive } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const OFFLINE_THRESHOLD_MS = 2 * 60 * 60 * 1000; // 2 saat

export default function WatcherStatusCard() {
  const { data: heartbeats = [], isLoading } = useQuery({
    queryKey: ['watcherHeartbeats'],
    queryFn: () => base44.entities.WatcherHeartbeat.list('-updated_date'),
    refetchInterval: 15000,
  });

  if (isLoading || heartbeats.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {heartbeats.map(hb => {
        const lastBeat = hb.last_heartbeat ? new Date(hb.last_heartbeat) : null;
        const isOnline = lastBeat && (new Date() - lastBeat) < OFFLINE_THRESHOLD_MS;
        const ys = hb.yandex_status;
        const yandexChecked = ys?.checked;
        const yandexOk = ys?.overall_ok;
        return (
          <Popover key={hb.id}>
            <PopoverTrigger asChild>
              <button
                className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${isOnline ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-red-50 text-red-600 hover:bg-red-100'}`}
              >
                {isOnline
                  ? <Wifi className="w-4 h-4" />
                  : <WifiOff className="w-4 h-4" />
                }
                <span className="hidden sm:inline">{hb.watcher_id}</span>
                {yandexChecked && (
                  yandexOk
                    ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                )}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-80 text-xs space-y-2" align="end">
              <div className="font-semibold text-sm flex items-center gap-2">
                {isOnline ? <Wifi className="w-4 h-4 text-emerald-600" /> : <WifiOff className="w-4 h-4 text-red-600" />}
                {hb.watcher_id}
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-muted-foreground">
                <span>Sürüm:</span><span className="font-medium text-foreground">{hb.version || '-'}</span>
                <span>İzlenen klasör:</span><span className="font-medium text-foreground">{hb.watched_folders || 0}</span>
                <span>Son sinyal:</span><span className="font-medium text-foreground">{lastBeat ? lastBeat.toLocaleString('tr-TR') : '-'}</span>
              </div>

              <div className="border-t pt-2 mt-2">
                <div className="font-semibold text-xs flex items-center gap-1.5 mb-1.5">
                  <HardDrive className="w-3.5 h-3.5" /> Yandex Disk Durumu
                </div>
                {!yandexChecked ? (
                  <p className="text-muted-foreground italic">Yandex Disk klasörü tespit edilmedi.</p>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      {ys.process_running
                        ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        : <AlertTriangle className="w-3.5 h-3.5 text-slate-400" />}
                      <span>Process: <strong>{ys.process_running ? 'Çalışıyor' : 'Tespit edilemedi'}</strong>{!ys.process_running && <span className="text-[10px] text-muted-foreground"> (UWP/yeni sürüm olabilir)</span>}</span>
                    </div>
                    {ys.sync_status && ys.sync_status !== 'unknown' && (
                      <div className="flex items-center gap-1.5">
                        {ys.sync_status === 'idle'
                          ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          : (ys.sync_status === 'busy' || ys.sync_status === 'index')
                            ? <AlertTriangle className="w-3.5 h-3.5 text-blue-500" />
                            : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                        <span>Eşitleme: <strong>{
                          ys.sync_status === 'idle' ? 'Tamamlandı (her şey eşit)' :
                          ys.sync_status === 'busy' ? 'Devam ediyor...' :
                          ys.sync_status === 'index' ? 'İndeksleniyor...' :
                          ys.sync_status === 'paused' ? 'Duraklatıldı' :
                          ys.sync_status === 'error' ? 'Hata' :
                          ys.sync_status
                        }</strong></span>
                      </div>
                    )}
                    {ys.status_file_age_minutes != null && (
                      <div className="flex items-center gap-1.5">
                        {ys.status_file_age_minutes < 10
                          ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                        <span>Durum dosyası: <strong>{ys.status_file_age_minutes} dk önce</strong></span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      {ys.yandex_folders_empty === 0
                        ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                      <span>Klasörler: <strong>{ys.yandex_folders_accessible}/{ys.yandex_folders_total}</strong> erişilebilir{ys.yandex_folders_empty > 0 ? ` (${ys.yandex_folders_empty} boş)` : ''}</span>
                    </div>
                    {ys.message && (
                      <p className={`mt-1.5 p-1.5 rounded text-[11px] ${yandexOk ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {ys.message}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}