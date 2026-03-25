import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { FileText, Building2, TrendingUp, AlertCircle, CheckCircle, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'];

export default function Dashboard() {
  const [records, setRecords] = useState([]);
  const [branches, setBranches] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [policyTypes, setPolicyTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [typeGroups, setTypeGroups] = useState(() => {
    try { return JSON.parse(localStorage.getItem('policiesTypeGroups') || '{}'); } catch { return {}; }
  });

  useEffect(() => {
    const loadData = async () => {
      const b = await base44.entities.Branch.list();
      const c = await base44.entities.Company.list();
      const pt = await base44.entities.PolicyType.list();
      const r = await base44.entities.PolicyRecord.list('-created_date', 500);
      setBranches(b);
      setCompanies(c);
      setPolicyTypes(pt);
      setRecords(r);
      setLoading(false);
    };
    loadData();
  }, []);

  // Reload typeGroups when window focus returns (user coming back from Policies)
  useEffect(() => {
    const handleFocus = () => {
      try {
        const updated = JSON.parse(localStorage.getItem('policiesTypeGroups') || '{}');
        // Only update if value actually changed
        if (JSON.stringify(updated) !== JSON.stringify(typeGroups)) {
          setTypeGroups(updated);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [typeGroups]);

  const filteredRecords = selectedBranch === 'all'
    ? records
    : records.filter(r => r.branch_id === selectedBranch);

  const completedRecords = filteredRecords.filter(r => r.extraction_status === 'completed');
  const pendingRecords = filteredRecords.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing');
  const failedRecords = filteredRecords.filter(r => r.extraction_status === 'failed');
  
  // Convert record's brüt_prim to TRY using kur (for EUR policies)
  const getPrimTRY = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    return prim * kur;
  };

  // Calculate total premium from all completed records (TRY equivalent)
  const totalPremium = records.filter(r => r.extraction_status === 'completed').reduce((sum, r) => sum + getPrimTRY(r), 0);

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  // Branch production stats
  const branchStats = branches.map(b => {
    const branchRecords = records.filter(r => r.branch_id === b.id && r.extraction_status === 'completed');
    return {
      name: b.name,
      count: branchRecords.length,
      prim: branchRecords.reduce((s, r) => s + getPrimTRY(r), 0),
      id: b.id
    };
  }).sort((a, b) => b.count - a.count);



  // Policy type stats — grouped by typeGroups if defined
  const typeStats = useMemo(() => {
    // Always read the latest typeGroups from localStorage
    let typeGroupsData = {};
    try {
      typeGroupsData = JSON.parse(localStorage.getItem('policiesTypeGroups') || '{}');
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
      const key = groupName || typeName;
      if (!grouped[key]) grouped[key] = { name: key, count: 0, prim: 0, isGroup: !!groupName };
      grouped[key].count += 1;
      grouped[key].prim += getPrimTRY(r);
    });

    return Object.values(grouped).sort((a, b) => b.count - a.count);
  }, [filteredRecords]);

  // Company stats
  const companyStats = companies.map(c => {
    const recs = filteredRecords.filter(r => r.company_id === c.id && r.extraction_status === 'completed');
    return { name: c.name, count: recs.length, prim: recs.reduce((s, r) => s + getPrimTRY(r), 0) };
  }).sort((a, b) => b.count - a.count);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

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
                <p className="text-3xl font-bold text-foreground mt-1">{filteredRecords.length}</p>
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
                <p className="text-2xl font-bold text-primary mt-1">
                  {new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(totalPremium)}
                </p>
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
                <p className="text-3xl font-bold text-green-600 mt-1">{completedRecords.length}</p>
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
                <p className="text-3xl font-bold text-amber-500 mt-1">{pendingRecords.length}</p>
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
                <p className="text-3xl font-bold text-red-500 mt-1">{failedRecords.length}</p>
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
            {branchStats.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">Henüz veri yok</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={branchStats} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Poliçe Sayısı" radius={[6, 6, 0, 0]}>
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
            {typeStats.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">Henüz veri yok</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={typeStats} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Adet" radius={[6, 6, 0, 0]}>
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
                {branches.map(b => {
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
                {typeStats.map((t, i) => (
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
                {companyStats.map((c, i) => (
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