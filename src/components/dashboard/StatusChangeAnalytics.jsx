import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Activity, ArrowRight, RefreshCw, CheckCircle, XCircle, Clock, AlertTriangle, Loader2, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const STATUS_LABELS = {
  pending: 'Bekliyor',
  processing: 'İşleniyor',
  completed: 'Tamamlandı',
  failed: 'Hatalı',
  pending_template: 'Şablon Bekliyor',
  pending_type: 'Tür Bekliyor',
  unknown: 'Bilinmiyor',
};

const STATUS_COLORS = {
  pending: 'text-amber-600 bg-muted/40',
  processing: 'text-blue-600 bg-muted/40',
  completed: 'text-emerald-600 bg-muted/40',
  failed: 'text-red-600 bg-muted/40',
  pending_template: 'text-purple-600 bg-purple-50',
  pending_type: 'text-cyan-600 bg-cyan-50',
};

function getDateKey(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
}

function getHourKey(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
}

export default function StatusChangeAnalytics({ mask }) {
  const [expanded, setExpanded] = useState(true);
  const [dateRange, setDateRange] = useState('today');

  const { data: logs = [], isLoading, refetch } = useQuery({
    queryKey: ['statusChangeLogs'],
    queryFn: () => base44.entities.StatusChangeLog.list('-created_date', 500),
    staleTime: 60000,
    refetchInterval: 180000,
  });

  const filteredLogs = useMemo(() => {
    const now = new Date();
    const today = new Date(now.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }));
    
    return logs.filter(log => {
      const logDate = new Date(log.created_date);
      if (dateRange === 'today') {
        return logDate >= today;
      }
      if (dateRange === '3days') {
        const threeDaysAgo = new Date(today);
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
        return logDate >= threeDaysAgo;
      }
      if (dateRange === '7days') {
        const sevenDaysAgo = new Date(today);
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        return logDate >= sevenDaysAgo;
      }
      return true;
    });
  }, [logs, dateRange]);

  const stats = useMemo(() => {
    const transitions = {};
    let totalChanges = 0;
    let completedCount = 0;
    let failedCount = 0;
    let resetCount = 0; // processing → pending (stuck resets)
    let retryCount = 0; // failed/pending_template → pending
    const byHour = {};
    const byDate = {};

    filteredLogs.forEach(log => {
      totalChanges++;
      const key = `${log.old_status || 'unknown'} → ${log.new_status}`;
      transitions[key] = (transitions[key] || 0) + 1;

      if (log.new_status === 'completed') completedCount++;
      if (log.new_status === 'failed') failedCount++;
      if (log.old_status === 'processing' && log.new_status === 'pending') resetCount++;
      if ((log.old_status === 'failed' || log.old_status === 'pending_template') && log.new_status === 'pending') retryCount++;

      const hour = getHourKey(log.created_date);
      byHour[hour] = (byHour[hour] || 0) + 1;

      const date = getDateKey(log.created_date);
      if (!byDate[date]) byDate[date] = { total: 0, completed: 0, failed: 0, resets: 0 };
      byDate[date].total++;
      if (log.new_status === 'completed') byDate[date].completed++;
      if (log.new_status === 'failed') byDate[date].failed++;
      if (log.old_status === 'processing' && log.new_status === 'pending') byDate[date].resets++;
    });

    // Sort transitions by count
    const sortedTransitions = Object.entries(transitions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    // Average time to complete (pending → completed chain)
    const successRate = totalChanges > 0 ? ((completedCount / totalChanges) * 100).toFixed(1) : 0;

    // Estimated wasted credits: resets + retries (each triggers an unnecessary LLM call)
    const estimatedWastedCredits = retryCount;

    return {
      totalChanges,
      completedCount,
      failedCount,
      resetCount,
      retryCount,
      sortedTransitions,
      successRate,
      estimatedWastedCredits,
      byDate: Object.entries(byDate).sort((a, b) => b[0].localeCompare(a[0])),
    };
  }, [filteredLogs]);

  return (
    <div className="sv-card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity className="w-4 h-4 md:w-5 md:h-5" style={{ color: '#FF7A59' }} />
          İşlem Analizi
          <span className="sv-lbl">(gerçek zamanlı)</span>
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Select value={dateRange} onValueChange={setDateRange}>
            <SelectTrigger className="sv-pill sv-sel" style={{ height: 34, fontSize: 12 }}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Bugün</SelectItem>
              <SelectItem value="3days">3 Gün</SelectItem>
              <SelectItem value="7days">7 Gün</SelectItem>
              <SelectItem value="all">Tümü</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={() => refetch()} className="h-8 w-8 p-0" style={{ color: '#FF7A59' }}>
            <RefreshCw className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setExpanded(e => !e)} className="h-8 w-8 p-0" style={{ color: '#FF7A59' }}>
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {expanded && (
        <div>
          {isLoading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              Bu dönemde henüz durum değişikliği kaydedilmedi.
              <br />
              <span className="text-xs">Yeni poliçeler eklendikçe veriler burada görünecek.</span>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Summary KPIs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8, marginTop: 18 }}>
                <div className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '12px 14px', borderRadius: 16 }}>
                  <div className="sv-lbl">Toplam İşlem</div>
                  <div className="sv-num" style={{ fontSize: 20 }}>{mask(stats.totalChanges.toLocaleString('tr-TR'))}</div>
                </div>
                <div className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '12px 14px', borderRadius: 16 }}>
                  <div className="sv-lbl">Tamamlanan</div>
                  <div className="sv-num" style={{ fontSize: 20, color: '#1f8f55' }}>{mask(stats.completedCount.toLocaleString('tr-TR'))}</div>
                </div>
                <div className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '12px 14px', borderRadius: 16 }}>
                  <div className="sv-lbl">Hatalı</div>
                  <div className="sv-num" style={{ fontSize: 20, color: '#e4503c' }}>{mask(stats.failedCount.toLocaleString('tr-TR'))}</div>
                </div>
                <div className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '12px 14px', borderRadius: 16 }}>
                  <div className="sv-lbl">Takılan Reset</div>
                  <div className="sv-num" style={{ fontSize: 20, color: '#F2A65A' }}>{mask(stats.resetCount.toLocaleString('tr-TR'))}</div>
                </div>
                <div className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '12px 14px', borderRadius: 16 }}>
                  <div className="sv-lbl">Başarı Oranı</div>
                  <div className="sv-num" style={{ fontSize: 20, color: '#FF7A59' }}>{mask(`%${stats.successRate}`)}</div>
                </div>
              </div>

              {/* Alert if wasted credits detected */}
              {stats.retryCount > 0 && (
                <div className="flex items-start gap-2 p-2.5 bg-muted/40 border border-amber-200 rounded-lg">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-800">
                    <strong>{stats.retryCount}</strong> kez failed/pending_template → pending geçişi tespit edildi.
                    Bu geçişlerin her biri potansiyel olarak gereksiz bir LLM çağrısı tetiklemiş olabilir.
                  </div>
                </div>
              )}

              {/* Transition Flow */}
              <div>
                <h4 className="text-xs font-bold text-foreground mb-2">En Sık Durum Geçişleri</h4>
                <div className="space-y-1">
                  {stats.sortedTransitions.map(([transition, count], i) => {
                    const [from, to] = transition.split(' → ');
                    const fromColor = STATUS_COLORS[from] || 'text-gray-600 bg-muted/40';
                    const toColor = STATUS_COLORS[to] || 'text-gray-600 bg-muted/40';
                    return (
                      <div key={i} className="flex items-center gap-2 text-xs py-1">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${fromColor}`}>
                          {STATUS_LABELS[from] || from}
                        </span>
                        <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${toColor}`}>
                          {STATUS_LABELS[to] || to}
                        </span>
                        <span className="ml-auto font-bold tabular-nums text-foreground">{mask(count.toLocaleString('tr-TR'))}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Daily Breakdown */}
              {stats.byDate.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-foreground mb-2">Günlük Dağılım</h4>
                  <div className="rounded-lg overflow-x-auto">
                    <table className="sv-tbl w-full text-[10px] md:text-xs">
                      <thead>
                        <tr className="bg-muted/50">
                          <th className="text-left py-1.5 px-2 font-semibold text-muted-foreground">Tarih</th>
                          <th className="text-right py-1.5 px-2 font-semibold text-muted-foreground">Toplam</th>
                          <th className="text-right py-1.5 px-2 font-semibold text-emerald-600">Tamamlanan</th>
                          <th className="text-right py-1.5 px-2 font-semibold text-red-600">Hatalı</th>
                          <th className="text-right py-1.5 px-2 font-semibold text-amber-600">Reset</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {stats.byDate.slice(0, 7).map(([date, data]) => (
                          <tr key={date} className="hover:bg-muted/20">
                            <td className="py-1.5 px-2 font-medium">{date}</td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums">{mask(data.total.toLocaleString('tr-TR'))}</td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums text-emerald-600">{mask(data.completed.toLocaleString('tr-TR'))}</td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums text-red-600">{mask(data.failed.toLocaleString('tr-TR'))}</td>
                            <td className="py-1.5 px-2 text-right font-bold tabular-nums text-amber-600">{mask(data.resets.toLocaleString('tr-TR'))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}