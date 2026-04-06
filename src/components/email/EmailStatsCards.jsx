import React, { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Mail, CheckCircle, XCircle, SkipForward, Loader2 } from 'lucide-react';

export default function EmailStatsCards({ logs, loading }) {
  const stats = useMemo(() => {
    const sent = logs.filter(l => l.status === 'sent').length;
    const skipped = logs.filter(l => l.status === 'skipped').length;
    const failed = logs.filter(l => l.status === 'failed').length;
    return { total: logs.length, sent, skipped, failed };
  }, [logs]);

  const cards = [
    { label: 'Toplam', value: stats.total, icon: Mail, color: 'blue', gradient: 'from-blue-500 to-blue-600' },
    { label: 'Gönderildi', value: stats.sent, icon: CheckCircle, color: 'emerald', gradient: 'from-emerald-400 to-green-500' },
    { label: 'Atlandı', value: stats.skipped, icon: SkipForward, color: 'amber', gradient: 'from-amber-400 to-orange-500' },
    { label: 'Hata', value: stats.failed, icon: XCircle, color: 'red', gradient: 'from-rose-400 to-red-500' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
      {cards.map(card => (
        <Card key={card.label} className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${card.gradient}`} />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-[10px] md:text-xs font-semibold text-muted-foreground uppercase tracking-wider">{card.label}</p>
                <div className="text-lg md:text-3xl font-extrabold text-foreground mt-1 tabular-nums">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : stats.total === 0 && card.label === 'Toplam' ? '0' : card.value.toLocaleString('tr-TR')}
                </div>
              </div>
              <div className={`w-8 h-8 md:w-11 md:h-11 rounded-xl bg-${card.color}-50 flex items-center justify-center`}>
                <card.icon className={`w-4 h-4 md:w-5 md:h-5 text-${card.color}-600`} />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}