import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { FileText, Building2, TrendingUp, AlertCircle, CheckCircle, Clock, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'];

export default function Dashboard() {
  const [selectedBranch, setSelectedBranch] = useState('all');

  const { data: branches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });
  const { data: records = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => base44.entities.PolicyRecord.list('-created_date', 500) });

  const loading = loadingBranches || loadingCompanies || loadingRecords;

  // Track type groups from localStorage with sync
  const [typeGroupsStr, setTypeGroupsStr] = useState(() => {
    try { return localStorage.getItem('policiesTypeGroups') || '{}'; } catch { return '{}'; }
  });

  useEffect(() => {
    const handleSync = () => {
      try {
        const current = localStorage.getItem('policiesTypeGroups') || '{}';
        setTypeGroupsStr(prev => prev !== current ? current : prev);
      } catch { /* ignore */ }
    };
    window.addEventListener('focus', handleSync);
    window.addEventListener('storage', handleSync);
    handleSync();
    return () => {
      window.removeEventListener('focus', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);



  // Convert record's brüt_prim to TRY using kur (for EUR policies)
  const getPrimTRY = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    return prim * kur;
  };

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  const filteredRecords = useMemo(() => {
    return selectedBranch === 'all'
      ? records
      : records.filter(r => r.branch_id === selectedBranch);
  }, [records, selectedBranch]);

  const completedRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'completed'), [filteredRecords]);
  const pendingRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing'), [filteredRecords]);
  const failedRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'failed'), [filteredRecords]);
  
  // Calculate total premium from filtered completed records (TRY equivalent)
  const totalPremium = useMemo(() => {
    return completedRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);
  }, [completedRecords]);

  // Branch production stats (always shows all branches)
  const branchStats = useMemo(() => {
    return branches.map(b => {
      const branchRecords = records.filter(r => r.branch_id === b.id && r.extraction_status === 'completed');
      return {
        name: b.name,
        count: branchRecords.length,
        prim: branchRecords.reduce((s, r) => s + getPrimTRY(r), 0),
        id: b.id
      };
    }).sort((a, b) => b.count - a.count);
  }, [branches, records]);



  // Policy type stats — grouped by typeGroups if defined
  const typeStats = useMemo(() => {
    let typeGroupsData = {};
    try {
      typeGroupsData = JSON.parse(typeGroupsStr);
    } catch {
      typeGroupsData = {};
    }

    const grouped = {};

    filteredRecords.forEach(r => {
      if (r.extraction_status !== 'completed') return;
      const typeName = r.policy_type_name || 'Diğer';
      // Find which group this type belongs to (case-insensitive)
      const groupName = Object.entries(typeGroupsData).find(([, types]) => 
        types.some(t => t.toLowerCase() === typeName.toLowerCase())
      )?.[0];
      
      let key = groupName;
      let displayName = groupName;
      let isGroup = !!groupName;

      // Auto-normalize common variations to prevent duplicates like "DASK" and "Dask"
      if (!groupName) {
        const tLower = typeName.toLowerCase();
        if (tLower.includes('dask') || tLower.includes('doğal afet')) displayName = 'DASK';
        else if (tLower.includes('kasko')) displayName = 'Kasko';
        else if (tLower.includes('tamamlayıcı')) displayName = 'Tamamlayıcı Sağlık';
        else if (tLower.includes('seyahat')) displayName = 'Seyahat Sağlık';
        else if (tLower.includes('ihtiyari') || tLower.includes('imm') || tLower.includes('mesuliyet')) displayName = 'İhtiyari Mali Sorumluluk (İMM)';
        else if (tLower.includes('trafik')) displayName = 'Trafik';
        else if (tLower.includes('sağlık') && !tLower.includes('tamamlayıcı') && !tLower.includes('seyahat')) displayName = 'Sağlık';
        else if (tLower.includes('ferdi kaza')) displayName = 'Ferdi Kaza';
        else if (tLower.includes('konut')) displayName = 'Konut';
        else if (tLower.includes('nakliyat')) displayName = 'Nakliyat';
        else if (tLower.includes('hayat')) displayName = 'Hayat';
        else displayName = typeName.charAt(0).toLocaleUpperCase('tr-TR') + typeName.slice(1).toLocaleLowerCase('tr-TR');
        
        key = displayName.toLocaleUpperCase('tr-TR');
        isGroup = false;
      }

      if (!grouped[key]) grouped[key] = { name: displayName, count: 0, prim: 0, isGroup };
      grouped[key].count += 1;
      grouped[key].prim += getPrimTRY(r);
    });

    return Object.values(grouped).sort((a, b) => b.count - a.count);
  }, [filteredRecords, typeGroupsStr]);

  // Company stats
  const companyStats = useMemo(() => {
    return companies.map(c => {
      const recs = filteredRecords.filter(r => r.company_id === c.id && r.extraction_status === 'completed');
      return { name: c.name, count: recs.length, prim: recs.reduce((s, r) => s + getPrimTRY(r), 0) };
    }).sort((a, b) => b.count - a.count);
  }, [companies, filteredRecords]);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
          <p className="text-muted-foreground text-sm mt-1">Şube üretim özeti</p>
        </div>
        <Select value={selectedBranch} onValueChange={setSelectedBranch}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Şube seç" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Şubeler</SelectItem>
            {branches.map(b => (
              <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="border-0 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Toplam Poliçe</p>
                <div className="text-3xl font-bold text-foreground mt-1">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : filteredRecords.length}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <FileText className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm bg-gradient-to-br from-primary/5 to-primary/10">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Toplam Prim</p>
                <div className="text-2xl font-bold text-primary mt-1">
                  {loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : formatPrim(totalPremium)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Tamamlanan</p>
                <div className="text-3xl font-bold text-green-600 mt-1">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : completedRecords.length}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Bekleyen</p>
                <div className="text-3xl font-bold text-amber-500 mt-1">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : pendingRecords.length}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-500" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Hatalı</p>
                <div className="text-3xl font-bold text-red-500 mt-1">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : failedRecords.length}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-red-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Branch Production Chart */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Şube Bazlı Üretim</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            ) : branchStats.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">Henüz veri yok</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={branchStats} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Poliçe Sayısı" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {branchStats.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Policy Type Chart */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">
              {selectedBranch === 'all' ? 'Poliçe Türü Dağılımı' : `Poliçe Türü - ${branches.find(b => b.id === selectedBranch)?.name}`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            ) : typeStats.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">Henüz veri yok</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={typeStats} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Adet" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {typeStats.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Branch Summary Table */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">Şube Detay Tablosu</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-3 px-4 text-muted-foreground font-medium">Şube</th>
                  <th className="text-right py-3 px-4 text-muted-foreground font-medium">Toplam</th>
                  <th className="text-right py-3 px-4 text-muted-foreground font-medium">Tamamlanan</th>
                  <th className="text-right py-3 px-4 text-muted-foreground font-medium">Bekleyen</th>
                  <th className="text-right py-3 px-4 text-muted-foreground font-medium">Hatalı</th>
                  <th className="text-right py-3 px-4 text-muted-foreground font-medium">Brüt Prim (TL)</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : branches.map(b => {
                  const br = records.filter(r => r.branch_id === b.id);
                  const done = br.filter(r => r.extraction_status === 'completed');
                  const pend = br.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing').length;
                  const fail = br.filter(r => r.extraction_status === 'failed').length;
                  const brPrim = done.reduce((s, r) => s + getPrimTRY(r), 0);
                  return (
                    <tr key={b.id} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                      <td className="py-3 px-4 font-medium">{b.name}</td>
                      <td className="py-3 px-4 text-right font-semibold">{br.length}</td>
                      <td className="py-3 px-4 text-right"><span className="text-green-600 font-medium">{done.length}</span></td>
                      <td className="py-3 px-4 text-right"><span className="text-amber-500 font-medium">{pend}</span></td>
                      <td className="py-3 px-4 text-right"><span className="text-red-500 font-medium">{fail}</span></td>
                      <td className="py-3 px-4 text-right font-semibold text-primary">{formatPrim(brPrim)}</td>
                    </tr>
                  );
                })}
                <tr className="bg-muted/40">
                  <td className="py-3 px-4 font-bold">Genel Toplam</td>
                  <td className="py-3 px-4 text-right font-bold">{records.length}</td>
                  <td className="py-3 px-4 text-right font-bold text-green-600">{records.filter(r => r.extraction_status === 'completed').length}</td>
                  <td className="py-3 px-4 text-right font-bold text-amber-500">{records.filter(r => ['pending','processing'].includes(r.extraction_status)).length}</td>
                  <td className="py-3 px-4 text-right font-bold text-red-500">{records.filter(r => r.extraction_status === 'failed').length}</td>
                  <td className="py-3 px-4 text-right font-bold text-primary">{formatPrim(totalPremium)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Policy Type & Company Prim Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Poliçe Türü — Brüt Prim</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-2 px-3 text-muted-foreground font-medium">Tür</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">Adet</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">Brüt Prim</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={3} className="py-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : typeStats.map((t, i) => (
                  <tr key={i} className={`border-b border-border/50 hover:bg-muted/30 ${t.isGroup ? 'bg-primary/5' : ''}`}>
                    <td className="py-2 px-3">
                      <span className={t.isGroup ? 'font-bold text-foreground' : 'font-medium'}>
                        {t.isGroup ? '📁 ' : ''}{t.name}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">{t.count}</td>
                    <td className="py-2 px-3 text-right font-semibold text-primary">{formatPrim(t.prim)}</td>
                  </tr>
                ))}
                {typeStats.length === 0 && <tr><td colSpan={3} className="py-6 text-center text-muted-foreground text-xs">Tanımlı tür yok</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Şirket Bazlı — Brüt Prim</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-2 px-3 text-muted-foreground font-medium">Şirket</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">Adet</th>
                  <th className="text-right py-2 px-3 text-muted-foreground font-medium">Brüt Prim</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={3} className="py-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : companyStats.map((c, i) => (
                  <tr key={i} className="border-b border-border/50 hover:bg-muted/30">
                    <td className="py-2 px-3 font-medium">{c.name}</td>
                    <td className="py-2 px-3 text-right">{c.count}</td>
                    <td className="py-2 px-3 text-right font-semibold text-primary">{formatPrim(c.prim)}</td>
                  </tr>
                ))}
                {companyStats.length === 0 && <tr><td colSpan={3} className="py-6 text-center text-muted-foreground text-xs">Tanımlı şirket yok</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}