import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Mail } from 'lucide-react';
import EmailDetailModal from './EmailDetailModal';

const statusConfig = {
  sent: { label: 'Gönderildi', className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  skipped: { label: 'Atlandı', className: 'bg-amber-100 text-amber-700 border-amber-200' },
  failed: { label: 'Hata', className: 'bg-red-100 text-red-700 border-red-200' },
};

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const formatPrim = (val) => {
  if (val == null || val === '') return '-';
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';
};

export default function EmailTable({ logs, loading }) {
  const [selectedLog, setSelectedLog] = useState(null);

  if (loading) {
    return (
      <Card className="border-0 shadow-sm">
        <CardContent className="py-16 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
          <Mail className="w-5 h-5 text-primary" />
          Mail Kayıtları ({logs.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {logs.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm">Henüz mail kaydı yok</div>
        ) : (
          <>
            {/* Mobile */}
            <div className="md:hidden space-y-2 px-4 pb-4">
              {logs.slice(0, 50).map(log => {
                const sc = statusConfig[log.status] || statusConfig.sent;
                return (
                  <div key={log.id} className="p-3 border border-border rounded-lg cursor-pointer active:bg-muted/50" onClick={() => setSelectedLog(log)}>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <p className="text-sm font-semibold truncate flex-1">{log.company_name || '-'}</p>
                      <Badge className={sc.className + ' text-[10px]'}>{sc.label}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{log.sigortali || '-'} • {log.policy_type_name || '-'}</p>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-xs text-muted-foreground">{formatDate(log.created_date)}</span>
                      <span className="text-xs font-bold text-primary">{formatPrim(log.brut_prim)}</span>
                    </div>
                    {log.skip_reason && <p className="text-[10px] text-amber-600 mt-1">{log.skip_reason}</p>}
                  </div>
                );
              })}
            </div>

            {/* Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-border">
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Tarih</th>
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Durum</th>
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Şirket</th>
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Şube</th>
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Tür</th>
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Sigortalı</th>
                    <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase">Prim</th>
                    <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase">Sebep</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {logs.slice(0, 100).map(log => {
                    const sc = statusConfig[log.status] || statusConfig.sent;
                    return (
                      <tr key={log.id} className="hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => setSelectedLog(log)}>
                        <td className="py-3 px-4 text-xs text-muted-foreground whitespace-nowrap">{formatDate(log.created_date)}</td>
                        <td className="py-3 px-4"><Badge className={sc.className + ' text-[10px]'}>{sc.label}</Badge></td>
                        <td className="py-3 px-4 font-semibold">{log.company_name || '-'}</td>
                        <td className="py-3 px-4 text-muted-foreground">{log.branch_name || '-'}</td>
                        <td className="py-3 px-4">{log.policy_type_name || '-'}</td>
                        <td className="py-3 px-4">{log.sigortali || '-'}</td>
                        <td className="py-3 px-4 text-right font-bold tabular-nums text-primary">{formatPrim(log.brut_prim)}</td>
                        <td className="py-3 px-4 text-xs text-muted-foreground max-w-[200px] truncate">{log.skip_reason || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>

      <EmailDetailModal
        log={selectedLog}
        open={!!selectedLog}
        onClose={() => setSelectedLog(null)}
      />
    </Card>
  );
}