import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Wifi, WifiOff, Monitor, Loader2 } from 'lucide-react';

const OFFLINE_THRESHOLD_MS = 2 * 60 * 60 * 1000; // 2 saat

export default function WatcherStatusCard() {
  const { data: heartbeats = [], isLoading } = useQuery({
    queryKey: ['watcherHeartbeats'],
    queryFn: () => base44.entities.WatcherHeartbeat.list('-updated_date'),
    refetchInterval: 15000,
  });

  if (isLoading) {
    return (
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4 flex items-center justify-center h-20">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (heartbeats.length === 0) {
    return (
      <Card className="border-0 shadow-sm border-l-4 border-l-muted">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
            <Monitor className="w-5 h-5 text-muted-foreground" />
          </div>
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Watcher Durumu</p>
            <p className="text-xs text-muted-foreground">Henüz bağlı watcher yok</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {heartbeats.map(hb => {
        const lastBeat = hb.last_heartbeat ? new Date(hb.last_heartbeat) : null;
        const now = new Date();
        const isOnline = lastBeat && (now - lastBeat) < OFFLINE_THRESHOLD_MS;
        const timeDiff = lastBeat ? Math.floor((now - lastBeat) / 1000) : null;

        let timeLabel = 'Bilinmiyor';
        if (timeDiff !== null) {
          if (timeDiff < 60) timeLabel = 'Az önce';
          else if (timeDiff < 3600) timeLabel = `${Math.floor(timeDiff / 60)} dk önce`;
          else if (timeDiff < 86400) timeLabel = `${Math.floor(timeDiff / 3600)} saat önce`;
          else timeLabel = `${Math.floor(timeDiff / 86400)} gün önce`;
        }

        return (
          <Card key={hb.id} className={`border-0 shadow-sm overflow-hidden border-l-4 ${isOnline ? 'border-l-emerald-500' : 'border-l-red-400'}`}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isOnline ? 'bg-emerald-50' : 'bg-red-50'}`}>
                  {isOnline
                    ? <Wifi className="w-5 h-5 text-emerald-600" />
                    : <WifiOff className="w-5 h-5 text-red-500" />
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold truncate">{hb.watcher_id}</p>
                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                      <span className="sm:hidden">●</span>
                      <span className="hidden sm:inline">● {isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Son sinyal: {timeLabel} • {hb.watched_folders || 0} klasör • {hb.version || '-'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}