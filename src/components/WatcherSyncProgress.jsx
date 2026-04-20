import { useState, useEffect } from 'react';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export default function WatcherSyncProgress({ syncResult, isLoading }) {
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    if (syncResult?.details?.length > 0) {
      const newLogs = syncResult.details.map((detail, idx) => ({
        id: idx,
        file: detail.split('|')[0]?.trim() || 'Bilinmeyen',
        status: detail.includes('silindi') ? 'deleted' : 'verified',
        timestamp: new Date().toLocaleTimeString('tr-TR')
      }));
      setLogs(prev => [...newLogs, ...prev].slice(0, 50)); // Last 50
    }
  }, [syncResult?.details]);

  if (!isLoading && !syncResult) return null;

  const cachePercent = syncResult?.server_records ? Math.round((syncResult?.disk_files / syncResult?.server_records) * 100) : 0;
  const syncPercent = syncResult?.deleted ? Math.round(((syncResult?.orphan_count - syncResult?.deleted) / syncResult?.orphan_count) * 100) : 0;

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Senkronizasyon İlerleme</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          
          {/* Cache Status */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Disk ↔ Sunucu</span>
              <span className="font-medium">{syncResult?.disk_files || 0} / {syncResult?.server_records || 0}</span>
            </div>
            <Progress value={cachePercent} className="h-2" />
            <p className="text-xs text-muted-foreground">{cachePercent}% eşleşti</p>
          </div>

          {/* Sync Status */}
          {syncResult?.orphan_count > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Orphan Temizleme</span>
                <span className="font-medium">{syncResult?.deleted || 0} / {syncResult?.orphan_count}</span>
              </div>
              <Progress value={syncPercent} className="h-2" />
              <p className="text-xs text-muted-foreground">{syncPercent}% tamamlandı</p>
            </div>
          )}

          {isLoading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              İşlem devam ediyor...
            </div>
          )}

          {syncResult && !isLoading && (
            <div className="flex items-center gap-2 text-sm text-green-600">
              <CheckCircle2 className="w-4 h-4" />
              İşlem tamamlandı
            </div>
          )}
        </CardContent>
      </Card>

      {/* Log Table */}
      {logs.length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Son İşlemler</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {logs.map(log => (
                <div key={log.id} className="flex items-center justify-between p-2 rounded-lg bg-muted/50 text-xs">
                  <div className="flex-1 min-w-0">
                    <p className="text-foreground truncate font-mono">{log.file}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                    <Badge variant={log.status === 'deleted' ? 'destructive' : 'secondary'} className="text-xs">
                      {log.status === 'deleted' ? 'Silindi' : 'Doğrulandı'}
                    </Badge>
                    <span className="text-muted-foreground">{log.timestamp}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}