import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Search, RefreshCw, Loader2, FilePlus, FileEdit, FileX, ArrowRightLeft, FileText } from 'lucide-react';

const EVENT_CONFIG = {
  created: { label: 'Yeni Eklendi', icon: FilePlus, color: 'bg-green-100 text-green-700 border-green-200' },
  modified: { label: 'Güncellendi', icon: FileEdit, color: 'bg-blue-100 text-blue-700 border-blue-200' },
  renamed: { label: 'Adı Değişti', icon: ArrowRightLeft, color: 'bg-amber-100 text-amber-700 border-amber-200' },
  deleted: { label: 'Silindi', icon: FileX, color: 'bg-red-100 text-red-700 border-red-200' },
};

export default function ChangeLog() {
  const [filterType, setFilterType] = useState('all');
  const [search, setSearch] = useState('');

  const { data: logs = [], isLoading, refetch } = useQuery({
    queryKey: ['fileChangeLogs'],
    queryFn: () => base44.entities.FileChangeLog.list('-created_date', 500),
  });

  const queryClient = useQueryClient();

  useEffect(() => {
    const unsubscribe = base44.entities.FileChangeLog.subscribe((event) => {
      queryClient.setQueryData(['fileChangeLogs'], (oldData) => {
        console.log("Real-time event received:", event);
        if (!oldData) return oldData;
        if (event.type === 'create') {
          if (oldData.some(item => item.id === event.id)) return oldData;
          return [event.data, ...oldData];
        }
        if (event.type === 'update') {
          return oldData.map(item => item.id === event.id ? event.data : item);
        }
        if (event.type === 'delete') {
          return oldData.filter(item => item.id !== event.id);
        }
        return oldData;
      });
      // Yedek olarak arka planda sunucudan da yenile
      queryClient.invalidateQueries({ queryKey: ['fileChangeLogs'] });
    });
    return () => unsubscribe();
  }, [queryClient]);

  const filtered = logs.filter(log => {
    if (filterType !== 'all' && log.event_type !== filterType) return false;
    if (search) {
      const s = search.toLowerCase();
      if (
        !log.file_name?.toLowerCase().includes(s) &&
        !log.old_file_name?.toLowerCase().includes(s) &&
        !log.folder_path?.toLowerCase().includes(s) &&
        !log.branch_name?.toLowerCase().includes(s)
      ) return false;
    }
    return true;
  });

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    const istanbul = new Date(d.getTime() + 3 * 60 * 60 * 1000);
    const day = String(istanbul.getUTCDate()).padStart(2, '0');
    const month = String(istanbul.getUTCMonth() + 1).padStart(2, '0');
    const year = istanbul.getUTCFullYear();
    const hour = String(istanbul.getUTCHours()).padStart(2, '0');
    const min = String(istanbul.getUTCMinutes()).padStart(2, '0');
    return `${day}.${month}.${year} ${hour}:${min}`;
  };

  const counts = {
    created: logs.filter(l => l.event_type === 'created').length,
    modified: logs.filter(l => l.event_type === 'modified').length,
    renamed: logs.filter(l => l.event_type === 'renamed').length,
    deleted: logs.filter(l => l.event_type === 'deleted').length,
  };

  return (
    <div className="p-3 md:p-6 space-y-3 md:space-y-4 max-w-7xl mx-auto">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg md:text-3xl font-extrabold text-foreground tracking-tight">Değişiklik Geçmişi</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5 md:mt-1">Dosya ekleme, silme, ad değişikliği ve güncelleme kayıtları</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="w-4 h-4 md:mr-2" />
          <span className="hidden md:inline">Yenile</span>
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
        {Object.entries(EVENT_CONFIG).map(([key, config]) => {
          const Icon = config.icon;
          return (
            <Card key={key} className={`border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${filterType === key ? 'ring-2 ring-primary' : ''}`} onClick={() => setFilterType(filterType === key ? 'all' : key)}>
              <CardContent className="p-2.5 md:p-4 flex items-center gap-2 md:gap-3">
                <div className={`w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center ${config.color}`}>
                  <Icon className="w-4 h-4 md:w-5 md:h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] md:text-xs text-muted-foreground font-semibold truncate">{config.label}</p>
                  <p className="text-lg md:text-2xl font-extrabold">{isLoading ? '-' : counts[key]}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-2 md:p-4 flex flex-wrap gap-2 md:gap-3 items-end">
          <div className="relative flex-1 min-w-[140px] md:min-w-48">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 md:w-4 md:h-4 text-muted-foreground" />
            <Input placeholder="Ara..." className="pl-8 md:pl-9 h-8 md:h-9 text-xs md:text-sm" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-[120px] md:w-44 h-8 md:h-9 text-xs md:text-sm">
              <SelectValue placeholder="Tür" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Değişiklikler</SelectItem>
              <SelectItem value="created">Yeni Eklenen</SelectItem>
              <SelectItem value="modified">Güncellenen</SelectItem>
              <SelectItem value="renamed">Adı Değişen</SelectItem>
              <SelectItem value="deleted">Silinen</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Mobile cards */}
      <div className="md:hidden space-y-2">
        {isLoading ? (
          <Card className="border-0 shadow-sm"><CardContent className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></CardContent></Card>
        ) : filtered.length === 0 ? (
          <Card className="border-0 shadow-sm"><CardContent className="py-12 text-center text-muted-foreground"><FileText className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Henüz değişiklik kaydı yok</p></CardContent></Card>
        ) : filtered.map(log => {
          const config = EVENT_CONFIG[log.event_type] || EVENT_CONFIG.created;
          const Icon = config.icon;
          return (
            <Card key={log.id} className="border-0 shadow-sm">
              <CardContent className="p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className={`gap-1 text-[10px] ${config.color}`}>
                    <Icon className="w-3 h-3" />
                    {config.label}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">{formatDate(log.created_date)}</span>
                </div>
                <p className="font-medium text-xs text-slate-800 break-all" title={log.file_name}>{log.file_name || '-'}</p>
                {log.event_type === 'renamed' && log.old_file_name && (
                  <p className="text-[11px] text-slate-500 break-all">Eski: {log.old_file_name}</p>
                )}
                <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1 border-t border-border/50">
                  <span className="truncate flex-1" title={log.folder_path}>{log.folder_path || '-'}</span>
                  {log.branch_name && <span className="ml-2 shrink-0 font-medium text-slate-600">{log.branch_name}</span>}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block border-0 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left py-3 px-4 font-semibold text-slate-600 text-xs uppercase tracking-wider">Tarih</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-600 text-xs uppercase tracking-wider">Tür</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-600 text-xs uppercase tracking-wider">Dosya</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-600 text-xs uppercase tracking-wider">Eski Ad</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-600 text-xs uppercase tracking-wider">Klasör</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-600 text-xs uppercase tracking-wider">Şube</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr><td colSpan={6} className="py-16 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="py-16 text-center text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p>Henüz değişiklik kaydı yok</p>
                </td></tr>
              ) : filtered.map(log => {
                const config = EVENT_CONFIG[log.event_type] || EVENT_CONFIG.created;
                const Icon = config.icon;
                return (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap text-xs">{formatDate(log.created_date)}</td>
                    <td className="py-2.5 px-4">
                      <Badge variant="outline" className={`gap-1 text-[11px] ${config.color}`}>
                        <Icon className="w-3 h-3" />
                        {config.label}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800 max-w-[250px] truncate" title={log.file_name}>{log.file_name || '-'}</td>
                    <td className="py-2.5 px-4 text-slate-500 max-w-[200px] truncate" title={log.old_file_name}>
                      {log.event_type === 'renamed' ? (log.old_file_name || '-') : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 max-w-[250px] truncate text-xs" title={log.folder_path}>{log.folder_path || '-'}</td>
                    <td className="py-2.5 px-4 text-slate-600 text-xs">{log.branch_name || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}