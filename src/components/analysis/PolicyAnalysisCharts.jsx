import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie } from 'recharts';
import { Loader2 } from 'lucide-react';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'];
const STATUS_COLORS = { completed: '#10b981', pending: '#f59e0b', failed: '#ef4444', processing: '#3b82f6' };

export default function PolicyAnalysisCharts({ records, loading }) {
  const companyData = useMemo(() => {
    const map = {};
    records.filter(r => r.extraction_status === 'completed').forEach(r => {
      const name = r.company_name || 'Tanımsız';
      if (!map[name]) map[name] = { name, count: 0 };
      map[name].count += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 10);
  }, [records]);

  const dailyData = useMemo(() => {
    const map = {};
    records.forEach(r => {
      const date = new Date(r.created_date);
      const key = date.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
      if (!map[key]) map[key] = { name: key, completed: 0, pending: 0, failed: 0 };
      const status = r.extraction_status === 'completed' ? 'completed' : r.extraction_status === 'failed' ? 'failed' : 'pending';
      map[key][status] = (map[key][status] || 0) + 1;
    });
    return Object.values(map).reverse().slice(0, 14).reverse();
  }, [records]);

  const statusData = useMemo(() => {
    const completed = records.filter(r => r.extraction_status === 'completed').length;
    const pending = records.filter(r => ['pending', 'pending_template', 'pending_type', 'processing'].includes(r.extraction_status)).length;
    const failed = records.filter(r => r.extraction_status === 'failed').length;
    return [
      { name: 'Tamamlanan', value: completed, fill: STATUS_COLORS.completed },
      { name: 'Bekleyen', value: pending, fill: STATUS_COLORS.pending },
      { name: 'Hatalı', value: failed, fill: STATUS_COLORS.failed },
    ].filter(d => d.value > 0);
  }, [records]);

  const typeData = useMemo(() => {
    const map = {};
    records.filter(r => r.policy_type_name).forEach(r => {
      const name = r.policy_type_name;
      if (!map[name]) map[name] = { name, count: 0 };
      map[name].count += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 8);
  }, [records]);

  if (loading) {
    return <Card className="border-0 shadow-sm"><CardContent className="py-16 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></CardContent></Card>;
  }

  if (records.length === 0) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-bold">Günlük Kayıtlar</CardTitle></CardHeader>
        <CardContent>
          {dailyData.length === 0 ? <p className="text-center text-muted-foreground text-sm py-8">Veri yok</p> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dailyData}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="completed" name="Tamamlanan" fill="#10b981" radius={[3, 3, 0, 0]} stackId="a" />
                <Bar dataKey="pending" name="Bekleyen" fill="#f59e0b" stackId="a" />
                <Bar dataKey="failed" name="Hatalı" fill="#ef4444" radius={[3, 3, 0, 0]} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-bold">Durum Dağılımı</CardTitle></CardHeader>
        <CardContent>
          <div className="flex items-center justify-center">
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={statusData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={4} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                  {statusData.map((entry, idx) => <Cell key={idx} fill={entry.fill} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-bold">Şirket Bazlı (Top 10)</CardTitle></CardHeader>
        <CardContent>
          {companyData.length === 0 ? <p className="text-center text-muted-foreground text-sm py-8">Veri yok</p> : (
            <ResponsiveContainer width="100%" height={Math.max(280, companyData.length * 36)}>
              <BarChart data={companyData} layout="vertical" barCategoryGap={6} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={140} interval={0} />
                <Tooltip />
                <Bar dataKey="count" name="Kayıt" radius={[0, 4, 4, 0]} barSize={22}>
                  {companyData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-bold">Poliçe Türleri (Top 8)</CardTitle></CardHeader>
        <CardContent>
          {typeData.length === 0 ? <p className="text-center text-muted-foreground text-sm py-8">Veri yok</p> : (
            <div className="space-y-2">
              {typeData.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium truncate max-w-[200px]">{item.name}</span>
                      <span className="text-xs font-bold tabular-nums">{item.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted/60 overflow-hidden">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(item.count / typeData[0].count) * 100}%` }} />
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