import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Mail, CheckCircle, XCircle, SkipForward, Loader2, Building2, GitBranch, TrendingUp, Search } from 'lucide-react';
import EmailStatsCards from '@/components/email/EmailStatsCards';
import EmailTable from '@/components/email/EmailTable';
import EmailCharts from '@/components/email/EmailCharts';

export default function EmailAnalysis() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['emailLogs'],
    queryFn: () => base44.entities.EmailLog.list('-created_date', 500),
  });

  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      if (statusFilter !== 'all' && log.status !== statusFilter) return false;
      if (companyFilter !== 'all' && log.company_name !== companyFilter) return false;
      if (typeFilter !== 'all' && log.policy_type_name !== typeFilter) return false;
      if (search) {
        const q = search.toLocaleLowerCase('tr-TR');
        const searchable = [log.subject, log.company_name, log.sigortali, log.branch_name, log.file_name, log.policy_type_name].map(v => String(v || '').toLocaleLowerCase('tr-TR')).join(' ');
        if (!searchable.includes(q)) return false;
      }
      if (dateRange !== 'all') {
        const logDate = new Date(log.created_date);
        const now = new Date();
        if (dateRange === 'today') {
          if (logDate.toDateString() !== now.toDateString()) return false;
        } else if (dateRange === 'week') {
          const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          if (logDate < weekAgo) return false;
        } else if (dateRange === 'month') {
          if (logDate.getMonth() !== now.getMonth() || logDate.getFullYear() !== now.getFullYear()) return false;
        }
      }
      return true;
    });
  }, [logs, statusFilter, companyFilter, typeFilter, search, dateRange]);

  const companies = useMemo(() => {
    const set = new Set();
    logs.forEach(l => { if (l.company_name) set.add(l.company_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [logs]);

  const policyTypes = useMemo(() => {
    const set = new Set();
    logs.forEach(l => { if (l.policy_type_name) set.add(l.policy_type_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [logs]);

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight">Analiz Mail</h1>
        <p className="text-muted-foreground text-xs md:text-sm mt-0.5">Gönderilen ve atlanan mail bildirimleri analizi</p>
      </div>

      <EmailStatsCards logs={logs} loading={isLoading} />

      <EmailCharts logs={logs} loading={isLoading} />

      {/* Filters */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Ara... (şirket, sigortalı, konu)"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Durumlar</SelectItem>
                <SelectItem value="sent">Gönderildi</SelectItem>
                <SelectItem value="skipped">Atlandı</SelectItem>
                <SelectItem value="failed">Hata</SelectItem>
              </SelectContent>
            </Select>
            <Select value={companyFilter} onValueChange={setCompanyFilter}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Şirket" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Şirketler</SelectItem>
                {companies.map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Tür" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Türler</SelectItem>
                {policyTypes.map(t => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Zamanlar</SelectItem>
                <SelectItem value="today">Bugün</SelectItem>
                <SelectItem value="week">Son 7 Gün</SelectItem>
                <SelectItem value="month">Bu Ay</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <EmailTable logs={filteredLogs} loading={isLoading} />
    </div>
  );
}