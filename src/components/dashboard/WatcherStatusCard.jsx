import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Wifi, WifiOff } from 'lucide-react';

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
        return (
          <div
            key={hb.id}
            title={`${hb.watcher_id} • ${hb.watched_folders || 0} klasör • ${hb.version || '-'}`}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium ${isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}
          >
            {isOnline
              ? <Wifi className="w-4 h-4" />
              : <WifiOff className="w-4 h-4" />
            }
            <span className="hidden sm:inline">{hb.watcher_id}</span>
          </div>
        );
      })}
    </div>
  );
}