import React, { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { FileText, CheckCircle, AlertCircle, Clock, Loader2 } from 'lucide-react';

export default function PolicyAnalysisStats({ records, loading, getPrimTRY }) {
  const stats = useMemo(() => {
    const completed = records.filter(r => r.extraction_status === 'completed').length;
    const pending = records.filter(r => ['pending', 'pending_template', 'pending_type'].includes(r.extraction_status)).length;
    const failed = records.filter(r => r.extraction_status === 'failed').length;
    const totalPrim = records.filter(r => r.extraction_status === 'completed').reduce((s, r) => s + getPrimTRY(r), 0);
    return { total: records.length, completed, pending, failed, totalPrim };
  }, [records, getPrimTRY]);

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  const cards = [
    { label: 'Toplam', value: stats.total, icon: FileText, gradient: 'from-blue-500 to-blue-600' },
    { label: 'Tamamlanan', value: stats.completed, icon: CheckCircle, gradient: 'from-emerald-400 to-green-500' },
    { label: 'Bekleyen', value: stats.pending, icon: Clock, gradient: 'from-amber-400 to-orange-500' },
    { label: 'Hatalı', value: stats.failed, icon: AlertCircle, gradient: 'from-rose-400 to-red-500' },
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
                  {loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : card.value.toLocaleString('tr-TR')}
                </div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-muted/50 flex items-center justify-center">
                <card.icon className="w-4 h-4 md:w-5 md:h-5 text-muted-foreground" />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}