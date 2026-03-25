import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { FileText, Building2, TrendingUp, AlertCircle, CheckCircle, Clock, Loader2, ChevronDown, ChevronRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import ProductionShareTable from '@/components/dashboard/ProductionShareTable';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'];
const CORE_MAIN_TYPES = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];

const getMainPolicyTypeName = (typeName = '') => {
  const normalizedTypeName = String(typeName).trim();
  const tLower = normalizedTypeName.toLocaleLowerCase('tr-TR');

  if (
    tLower.includes('trafik') ||
    tLower.includes('karayolları motorlu araçlar') ||
    tLower.includes('zorunlu mali sorumluluk') ||
    tLower.includes('yeşil kart')
  ) return 'Trafik';
  if (tLower.includes('kasko')) return 'Kasko';
  if (tLower.includes('dask') || tLower.includes('doğal afet')) return 'DASK';
  if (tLower.includes('konut')) return 'Konut';
  if (tLower.includes('tamamlayıcı') || tLower.includes('sağlık')) return 'Sağlık';
  if (tLower.includes('işyeri')) return 'İşyeri';
  if (tLower.includes('imm') || tLower.includes('ihtiyari mali mesuliyet')) return 'İMM';
  if (tLower.includes('ferdi kaza') || tLower === 'fk') return 'FK';
  if (tLower.includes('seyahat')) return 'Seyahat';
  if (tLower.includes('hayat')) return 'Hayat';
  if (tLower.includes('nakliyat')) return 'Nakliyat';
  if (
    tLower.includes('mali mesuliyet') ||
    tLower.includes('mesuliyet') ||
    tLower.includes('işletme sorumluluğu') ||
    tLower.includes('sorumluluk')
  ) return 'Sorumluluk';
  return normalizedTypeName || 'Tanımsız';
};

export default function Dashboard() {
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [selectedCompany, setSelectedCompany] = useState('all');
  const [expandedTypes, setExpandedTypes] = useState(true);

  const { data: branches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });
  const { data: records = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => base44.entities.PolicyRecord.list('-created_date') });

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

  const parsedTypeGroups = useMemo(() => {
    try {
      return JSON.parse(typeGroupsStr || '{}');
    } catch {
      return {};
    }
  }, [typeGroupsStr]);

  const getDashboardTypeName = (typeName = '') => {
    const normalizedTypeName = String(typeName).trim();
    const lowerTypeName = normalizedTypeName.toLocaleLowerCase('tr-TR');

    const matchedGroup = Object.entries(parsedTypeGroups).find(([, typeNames]) =>
      (typeNames || []).some((name) => String(name).trim().toLocaleLowerCase('tr-TR') === lowerTypeName)
    );

    if (matchedGroup) {
      const groupedMainTypeName = getMainPolicyTypeName(matchedGroup[0]);
      if (CORE_MAIN_TYPES.includes(groupedMainTypeName)) {
        return groupedMainTypeName;
      }
    }

    const mainTypeName = getMainPolicyTypeName(normalizedTypeName);
    return CORE_MAIN_TYPES.includes(mainTypeName) ? mainTypeName : null;
  };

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
    }).sort((a, b) => b.prim - a.prim);
  }, [branches, records]);

  const branchTableStats = useMemo(() => {
    return branches.map(b => {
      const branchRecords = records.filter(r => r.branch_id === b.id);
      const completed = branchRecords.filter(r => r.extraction_status === 'completed');
      const pending = branchRecords.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing').length;
      const failed = branchRecords.filter(r => r.extraction_status === 'failed').length;

      return {
        id: b.id,
        name: b.name,
        total: branchRecords.length,
        completed: completed.length,
        pending,
        failed,
        prim: completed.reduce((s, r) => s + getPrimTRY(r), 0)
      };
    }).sort((a, b) => b.prim - a.prim);
  }, [branches, records]);



  // Policy type stats — always grouped by ana poliçe türleri
  const typeStats = useMemo(() => {
    const grouped = {};

    filteredRecords.forEach(r => {
      if (r.extraction_status !== 'completed') return;

      const mainTypeName = getDashboardTypeName(r.policy_type_name);
      if (!mainTypeName) return;

      if (!grouped[mainTypeName]) {
        grouped[mainTypeName] = { name: mainTypeName.toLocaleUpperCase('tr-TR'), count: 0, prim: 0 };
      }

      grouped[mainTypeName].count += 1;
      grouped[mainTypeName].prim += getPrimTRY(r);
    });

    return Object.values(grouped).sort((a, b) => b.prim - a.prim);
  }, [filteredRecords, parsedTypeGroups]);

  // Company stats
  const companyStats = useMemo(() => {
    return companies.map(c => {
      const recs = filteredRecords.filter(r => r.company_id === c.id && r.extraction_status === 'completed');
      return { id: c.id, name: c.name, count: recs.length, prim: recs.reduce((s, r) => s + getPrimTRY(r), 0) };
    }).sort((a, b) => b.prim - a.prim);
  }, [companies, filteredRecords]);

  const companyShareStats = useMemo(() => {
    const totalCompanyPrim = companyStats.reduce((sum, company) => sum + company.prim, 0);

    return companyStats.map(company => ({
      ...company,
      share: totalCompanyPrim > 0 ? (company.prim / totalCompanyPrim) * 100 : 0,
    }));
  }, [companyStats]);

  const selectedCompanyBranchStats = useMemo(() => {
    if (selectedCompany === 'all') return [];

    const branchMap = {};
    const selectedCompanyRecords = filteredRecords.filter(
      r => r.company_id === selectedCompany && r.extraction_status === 'completed'
    );
    const totalCompanyPrim = selectedCompanyRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);

    selectedCompanyRecords.forEach(record => {
      const key = record.branch_id || 'unknown';
      if (!branchMap[key]) {
        branchMap[key] = {
          id: key,
          name: record.branch_name || 'Tanımsız Şube',
          count: 0,
          prim: 0,
          share: 0,
        };
      }

      branchMap[key].count += 1;
      branchMap[key].prim += getPrimTRY(record);
    });

    return Object.values(branchMap)
      .map(branch => ({
        ...branch,
        share: totalCompanyPrim > 0 ? (branch.prim / totalCompanyPrim) * 100 : 0,
      }))
      .sort((a, b) => b.prim - a.prim);
  }, [filteredRecords, selectedCompany]);

  const selectedCompanyName = useMemo(() => {
    if (selectedCompany === 'all') return '';
    return companies.find(company => company.id === selectedCompany)?.name || '';
  }, [companies, selectedCompany]);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground text-sm mt-1.5">Şube üretim özeti ve performans analizi</p>
        </div>
        <Select value={selectedBranch} onValueChange={setSelectedBranch}>
          <SelectTrigger className="w-52 font-medium">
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
        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-blue-600" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Poliçe</p>
                <div className="text-3xl font-extrabold text-foreground mt-2 tabular-nums">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : filteredRecords.length.toLocaleString('tr-TR')}</div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center">
                <FileText className="w-5 h-5 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-indigo-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Prim</p>
                <div className="text-2xl font-extrabold text-primary mt-2 tabular-nums">
                  {loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : formatPrim(totalPremium)}
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-green-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tamamlanan</p>
                <div className="text-3xl font-extrabold text-emerald-600 mt-2 tabular-nums">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : completedRecords.length.toLocaleString('tr-TR')}</div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-emerald-50 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-emerald-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-400 to-orange-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Bekleyen</p>
                <div className="text-3xl font-extrabold text-amber-500 mt-2 tabular-nums">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : pendingRecords.length.toLocaleString('tr-TR')}</div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-amber-50 flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-500" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-rose-400 to-red-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Hatalı</p>
                <div className="text-3xl font-extrabold text-red-500 mt-2 tabular-nums">{loading ? <Loader2 className="w-6 h-6 animate-spin mt-1" /> : failedRecords.length.toLocaleString('tr-TR')}</div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-red-50 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-red-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* Branch Production Chart */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-bold tracking-tight">Şube Bazlı Üretim</CardTitle>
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
           <CardHeader className="pb-2 flex items-center justify-between">
             <CardTitle className="text-lg font-bold tracking-tight">
               {selectedBranch === 'all' ? 'Poliçe Türü Dağılımı' : `Poliçe Türü - ${branches.find(b => b.id === selectedBranch)?.name}`}
             </CardTitle>
             <Button variant="ghost" size="sm" onClick={() => setExpandedTypes(!expandedTypes)} className="p-1 h-auto">
               {expandedTypes ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
             </Button>
           </CardHeader>
           {expandedTypes && (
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
                     <Bar dataKey="prim" name="Brüt Prim" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                       {typeStats.map((_, i) => (
                         <Cell key={i} fill={COLORS[i % COLORS.length]} />
                       ))}
                     </Bar>
                   </BarChart>
                 </ResponsiveContainer>
               )}
             </CardContent>
           )}
         </Card>
      </div>

      {/* Branch Summary Table */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-bold tracking-tight">Şube Detay Tablosu</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-border">
                  <th className="text-left py-3.5 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şube</th>
                  <th className="text-right py-3.5 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Toplam</th>
                  <th className="text-right py-3.5 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Tamamlanan</th>
                  <th className="text-right py-3.5 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Bekleyen</th>
                  <th className="text-right py-3.5 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Hatalı</th>
                  <th className="text-right py-3.5 px-5 text-xs font-bold text-muted-foreground uppercase tracking-wider">Brüt Prim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {loading ? (
                  <tr><td colSpan={6} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : branchTableStats.map((branch, idx) => (
                  <tr key={branch.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3.5 px-5 font-semibold">{branch.name}</td>
                    <td className="py-3.5 px-5 text-right font-bold tabular-nums">{branch.total.toLocaleString('tr-TR')}</td>
                    <td className="py-3.5 px-5 text-right tabular-nums"><span className="inline-flex items-center gap-1.5 text-emerald-600 font-semibold"><span className="w-2 h-2 rounded-full bg-emerald-500" />{branch.completed.toLocaleString('tr-TR')}</span></td>
                    <td className="py-3.5 px-5 text-right tabular-nums"><span className="inline-flex items-center gap-1.5 text-amber-500 font-semibold"><span className="w-2 h-2 rounded-full bg-amber-400" />{branch.pending.toLocaleString('tr-TR')}</span></td>
                    <td className="py-3.5 px-5 text-right tabular-nums"><span className="inline-flex items-center gap-1.5 text-red-500 font-semibold"><span className="w-2 h-2 rounded-full bg-red-500" />{branch.failed.toLocaleString('tr-TR')}</span></td>
                    <td className="py-3.5 px-5 text-right font-bold tabular-nums text-primary">{formatPrim(branch.prim)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/30">
                  <td className="py-4 px-5 font-extrabold text-sm">Genel Toplam</td>
                  <td className="py-4 px-5 text-right font-extrabold tabular-nums">{records.length.toLocaleString('tr-TR')}</td>
                  <td className="py-4 px-5 text-right font-extrabold tabular-nums text-emerald-600">{records.filter(r => r.extraction_status === 'completed').length.toLocaleString('tr-TR')}</td>
                  <td className="py-4 px-5 text-right font-extrabold tabular-nums text-amber-500">{records.filter(r => ['pending','processing'].includes(r.extraction_status)).length.toLocaleString('tr-TR')}</td>
                  <td className="py-4 px-5 text-right font-extrabold tabular-nums text-red-500">{records.filter(r => r.extraction_status === 'failed').length.toLocaleString('tr-TR')}</td>
                  <td className="py-4 px-5 text-right font-extrabold tabular-nums text-primary">{formatPrim(totalPremium)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Company Prim Table */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-bold tracking-tight">Şirket Bazlı — Brüt Prim</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-border">
                  <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şirket</th>
                  <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Adet</th>
                  <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Brüt Prim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {loading ? (
                  <tr><td colSpan={3} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : companyStats.flatMap((c) => {
                  const rows = [
                    <tr
                      key={c.id}
                      className={`cursor-pointer transition-colors ${selectedCompany === c.id ? 'bg-primary/5 border-l-4 border-l-primary' : 'hover:bg-muted/30 border-l-4 border-l-transparent'}`}
                      onClick={() => setSelectedCompany(selectedCompany === c.id ? 'all' : c.id)}
                    >
                      <td className="py-3 px-4 font-semibold">{c.name}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium">{c.count.toLocaleString('tr-TR')}</td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-primary">{formatPrim(c.prim)}</td>
                    </tr>
                  ];

                  if (selectedCompany === c.id) {
                    rows.push(
                      <tr key={`detail-${c.id}`}>
                        <td colSpan={3} className="p-4 bg-muted/10">
                          <div className="mb-3">
                            <h3 className="text-sm font-bold text-foreground">{selectedCompanyName} — Şube Oranları</h3>
                            <p className="text-xs text-muted-foreground mt-0.5">Şirkete tıklayarak şube dağılımını görüntüleyin</p>
                          </div>
                          <div className="overflow-x-auto rounded-lg border border-border bg-card">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b-2 border-border">
                                  <th className="py-2.5 px-3 text-left text-xs font-bold text-muted-foreground uppercase tracking-wider">Şube</th>
                                  <th className="py-2.5 px-3 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider">Adet</th>
                                  <th className="py-2.5 px-3 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider">Brüt Prim</th>
                                  <th className="py-2.5 px-3 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider">Pay</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/40">
                                {selectedCompanyBranchStats.map((branch) => (
                                  <tr key={branch.id} className="hover:bg-muted/20 transition-colors">
                                    <td className="py-2.5 px-3 font-semibold">{branch.name}</td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">{branch.count.toLocaleString('tr-TR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-primary">{formatPrim(branch.prim)}</td>
                                    <td className="py-2.5 px-3 text-right font-bold tabular-nums">%{branch.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                                  </tr>
                                ))}
                                {selectedCompanyBranchStats.length === 0 && (
                                  <tr>
                                    <td colSpan={4} className="py-6 text-center text-xs text-muted-foreground">Bu şirket için şube verisi bulunamadı.</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return rows;
                })}
                {companyStats.length === 0 && <tr><td colSpan={3} className="py-8 text-center text-muted-foreground text-xs">Tanımlı şirket yok</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-bold tracking-tight">Toplam Üretim Payı</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-border">
                  <th className="text-left py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Şirket</th>
                  <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Pay</th>
                  <th className="text-right py-3 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Brüt Prim</th>
                  <th className="py-3 px-4 w-28"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {loading ? (
                  <tr><td colSpan={4} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : companyShareStats.map((company) => (
                  <tr key={company.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4 font-semibold">{company.name}</td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-primary">%{company.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatPrim(company.prim)}</td>
                    <td className="py-3 px-4 w-28">
                      <div className="h-2 rounded-full bg-muted/60 overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-r from-primary to-indigo-500 transition-all duration-500" style={{ width: `${Math.min(company.share, 100)}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
                {companyShareStats.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-muted-foreground text-xs">Pay hesaplanacak veri yok</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      <ProductionShareTable
        records={records}
        branches={branches}
        companies={companies}
        loading={loading}
        getDashboardTypeName={getDashboardTypeName}
        getPrimTRY={getPrimTRY}
        formatPrim={formatPrim}
      />
    </div>
  );
}