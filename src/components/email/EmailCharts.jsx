import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import { Loader2 } from 'lucide-react';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'];
const STATUS_COLORS = { sent: '#10b981', skipped: '#f59e0b', failed: '#ef4444' };

export default function EmailCharts({ logs, loading }) {
  const companyData = useMemo(() => {
    const map = {};
    logs.filter(l => l.status === 'sent').forEach(l => {
      const name = l.company_name || 'Tanımsız';
      if (!map[name]) map[name] = { name, count: 0 };
      map[name].count += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 10);
  }, [logs]);

  const dailyData = useMemo(() => {
    const map = {};
    logs.forEach(l => {
      const date = new Date(l.created_date);
      const key = date.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
      if (!map[key]) map[key] = { name: key, sent: 0, skipped: 0, failed: 0 };
      map[key][l.status] = (map[key][l.status] || 0) + 1;
    });
    return Object.values(map).reverse().slice(0, 14).reverse();
  }, [logs]);

  const statusData = useMemo(() => {
    const sent = logs.filter(l => l.status === 'sent').length;
    const skipped = logs.filter(l => l.status === 'skipped').length;
    const failed = logs.filter(l => l.status === 'failed').length;
    return [
      { name: 'Gönderildi', value: sent, fill: STATUS_COLORS.sent },
      { name: 'Atlandı', value: skipped, fill: STATUS_COLORS.skipped },
      { name: 'Hata', value: failed, fill: STATUS_COLORS.failed },
    ].filter(d => d.value > 0);
  }, [logs]);

  const skipReasonData = useMemo(() => {
    const map = {};
    logs.filter(l => l.status === 'skipped' && l.skip_reason).forEach(l => {
      const reason = l.skip_reason;
      if (!map[reason]) map[reason] = { name: reason, count: 0 };
      map[reason].count += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 8);
  }, [logs]);

  if (loading) {
    return (
      <Card className="border-0 shadow-sm">
        <CardContent className="py-16 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  if (logs.length === 0) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
      {/* Günlük gönderim */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Günlük Gönderim</CardTitle>
        </CardHeader>
        <CardContent>
          {dailyData.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-8">Veri yok</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dailyData}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="sent" name="Gönderildi" fill="#10b981" radius={[3, 3, 0, 0]} stackId="a" />
                <Bar dataKey="skipped" name="Atlandı" fill="#f59e0b" radius={[0, 0, 0, 0]} stackId="a" />
                <Bar dataKey="failed" name="Hata" fill="#ef4444" radius={[3, 3, 0, 0]} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Durum dağılımı */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Durum Dağılımı</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center">
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {statusData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Şirket bazlı gönderim */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Şirket Bazlı Gönderim (Top 10)</CardTitle>
        </CardHeader>
        <CardContent>
          {companyData.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-8">Veri yok</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={companyData} layout="vertical">
                <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={120} />
                <Tooltip />
                <Bar dataKey="count" name="Gönderim" radius={[0, 4, 4, 0]}>
                  {companyData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Atlanma sebepleri */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Atlanma Sebepleri</CardTitle>
        </CardHeader>
        <CardContent>
          {skipReasonData.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-8">Atlanma kaydı yok</p>
          ) : (
            <div className="space-y-2">
              {skipReasonData.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium truncate max-w-[200px]">{item.name}</span>
                      <span className="text-xs font-bold tabular-nums">{item.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all"
                        style={{ width: `${(item.count / skipReasonData[0].count) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}