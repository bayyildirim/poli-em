import React, { useState, useMemo, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { FileText, CheckCircle, AlertCircle, Clock, Loader2, Search, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import PolicyAnalysisStats from '@/components/analysis/PolicyAnalysisStats';
import PolicyAnalysisCharts from '@/components/analysis/PolicyAnalysisCharts';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';

export default function EmailAnalysis() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('__pending__');
  const [dateRange, setDateRange] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;
  const [typeGroups, setTypeGroups] = useState({});
  const [globalMainTypes, setGlobalMainTypes] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const queryClient = useQueryClient();

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['policyAnalysisRecords'],
    queryFn: () => loadAllPolicyRecords(),
  });

  // Real-time subscription: silinen/güncellenen kayıtları anında yansıt
  useEffect(() => {
    const unsubscribe = base44.entities.PolicyRecord.subscribe((event) => {
      queryClient.invalidateQueries({ queryKey: ['policyAnalysisRecords'] });
    });
    return unsubscribe;
  }, [queryClient]);

  useEffect(() => {
    base44.auth.me().then(u => {
      setCurrentUser(u);
      if (u && u.role !== 'admin') {
        const userBranchId = u.branch_id || u.data?.branch_id;
        const userBranchName = u.branch_name || u.data?.branch_name;
        if (userBranchName !== 'MERKEZ' && userBranchId) {
          setBranchFilter(userBranchId);
        } else {
          setBranchFilter('all');
        }
      } else {
        setBranchFilter('all');
      }
      setUserLoaded(true);
    }).catch(() => { setBranchFilter('all'); setUserLoaded(true); });
  }, []);

  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });

  useEffect(() => {
    base44.auth.me().then(u => {
      if (!u) return;
      base44.entities.UserSettings.filter({ user_email: u.email, page: 'companies' }).then(settings => {
        if (settings?.[0]?.type_groups) setTypeGroups(JSON.parse(settings[0].type_groups));
      }).catch(() => {});
    }).catch(() => {});
  }, []);

  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (r.document_type !== 'Poliçe') return false;
      const typeName = (r.policy_type_name || '').toLocaleLowerCase('tr-TR');
      if (typeName.includes('trafik') || typeName.includes('dask') || typeName.includes('hayat')) return false;
      const companyName = (r.company_name || '').toLocaleLowerCase('tr-TR');
      if (companyName.includes('quick hayat') || companyName.includes('hayat')) return false;
      // Şube bazlı filtreleme: admin ve Merkez tümünü görür, diğerleri sadece kendi şubesini
      if (currentUser && currentUser.role !== 'admin') {
        const userBranchId = currentUser.branch_id || currentUser.data?.branch_id;
        const userBranchName = currentUser.branch_name || currentUser.data?.branch_name;
        if (userBranchName !== 'MERKEZ' && userBranchId) {
          if (r.branch_id !== userBranchId) return false;
        }
      }
      if (statusFilter !== 'all' && r.extraction_status !== statusFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (typeFilter !== 'all' && r.policy_type_name !== typeFilter) return false;
      if (search) {
        const q = search.toLocaleLowerCase('tr-TR');
        const searchable = [r.file_name, r.company_name, r.branch_name, r.policy_type_name, r.extracted_data?.adi_soyadi, r.extracted_data?.sigortali_adi, r.extracted_data?.plaka].map(v => String(v || '').toLocaleLowerCase('tr-TR')).join(' ');
        if (!searchable.includes(q)) return false;
      }
      if (dateRange !== 'all') {
        const d = new Date(r.created_date);
        const now = new Date();
        if (dateRange === 'today') { if (d.toDateString() !== now.toDateString()) return false; }
        else if (dateRange === 'week') { if (d < new Date(now.getTime() - 7 * 86400000)) return false; }
        else if (dateRange === 'month') { if (d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear()) return false; }
      }
      return true;
    });
  }, [records, statusFilter, companyFilter, branchFilter, typeFilter, search, dateRange, currentUser]);

  // Filtreler değiştiğinde ilk sayfaya dön
  useEffect(() => { setCurrentPage(1); }, [statusFilter, companyFilter, branchFilter, typeFilter, search, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRecords = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRecords.slice(start, start + PAGE_SIZE);
  }, [filteredRecords, safePage]);

  const uniqueTypes = useMemo(() => {
    const set = new Set();
    records.forEach(r => { if (r.policy_type_name) set.add(r.policy_type_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [records]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const getPrimTRY = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    return prim * kur;
  };

  const formatPrim = (val) => {
    if (!val) return '-';
    return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';
  };

  const statusConfig = {
    completed: { label: 'Ok', className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    processing: { label: 'İşleniyor', className: 'bg-blue-100 text-blue-700 border-blue-200' },
    pending: { label: 'Bekliyor', className: 'bg-amber-100 text-amber-700 border-amber-200' },
    failed: { label: 'Hatalı', className: 'bg-red-100 text-red-700 border-red-200' },
    pending_template: { label: 'Şablon', className: 'bg-orange-100 text-orange-700 border-orange-200' },
    pending_type: { label: 'Tür Bek', className: 'bg-purple-100 text-purple-700 border-purple-200' },
  };

  if (!userLoaded || isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight">Poliçe Analiz</h1>
        <p className="text-muted-foreground text-xs md:text-sm mt-0.5">Tüm poliçe kayıtlarının analizi ve detaylı inceleme</p>
      </div>

      {(() => {
        if (!currentUser) return null;
        const userRole = currentUser.role || currentUser.data?.role;
        if (userRole === 'admin') {
          return (
            <>
              <PolicyAnalysisStats records={filteredRecords} loading={isLoading} getPrimTRY={getPrimTRY} />
              <PolicyAnalysisCharts records={filteredRecords} loading={isLoading} />
            </>
          );
        }
        const userBranch = currentUser.branch_name || currentUser.data?.branch_name || '';
        if (userBranch === 'MERKEZ') {
          return (
            <>
              <PolicyAnalysisStats records={filteredRecords} loading={isLoading} getPrimTRY={getPrimTRY} />
              <PolicyAnalysisCharts records={filteredRecords} loading={isLoading} />
            </>
          );
        }
        return null;
      })()}

      {/* Filters */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-2 md:p-4">
          <div className="grid grid-cols-2 gap-1.5 md:flex md:flex-wrap md:gap-3">
            <div className="relative col-span-2 md:flex-1 md:min-w-[200px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 md:w-4 md:h-4 text-muted-foreground" />
              <Input placeholder="Ara..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 md:pl-9 h-8 md:h-9 text-xs md:text-sm w-full" />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full md:w-36 h-8 md:h-9 text-xs md:text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Durumlar</SelectItem>
                <SelectItem value="completed">Tamamlanan</SelectItem>
                <SelectItem value="pending">Bekleyen</SelectItem>
                <SelectItem value="processing">İşleniyor</SelectItem>
                <SelectItem value="failed">Hatalı</SelectItem>
              </SelectContent>
            </Select>
            <Select value={branchFilter} onValueChange={setBranchFilter}>
              <SelectTrigger className="w-full md:w-40 h-8 md:h-9 text-xs md:text-sm"><SelectValue placeholder="Şube" /></SelectTrigger>
              <SelectContent>
                {(currentUser?.role === 'admin' || (currentUser?.branch_name || currentUser?.data?.branch_name) === 'MERKEZ') && (
                  <SelectItem value="all">Tüm Şubeler</SelectItem>
                )}
                {branches
                  .filter(b => {
                    if (currentUser?.role === 'admin' || (currentUser?.branch_name || currentUser?.data?.branch_name) === 'MERKEZ') return true;
                    const userBranchId = currentUser?.branch_id || currentUser?.data?.branch_id;
                    return userBranchId && b.id === userBranchId;
                  })
                  .map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={companyFilter} onValueChange={setCompanyFilter}>
              <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm"><SelectValue placeholder="Şirket" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Şirketler</SelectItem>
                {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm"><SelectValue placeholder="Tür" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Türler</SelectItem>
                {uniqueTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger className="w-full md:w-36 h-8 md:h-9 text-xs md:text-sm"><SelectValue /></SelectTrigger>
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

      {/* Table */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            Poliçe Kayıtları ({filteredRecords.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {isLoading ? (
            <div className="py-16 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">Kayıt bulunamadı</div>
          ) : (
            <>
              {/* Mobile */}
              <div className="md:hidden space-y-2 px-4 pb-4">
                {pagedRecords.map(r => {
                  const sc = statusConfig[r.extraction_status] || statusConfig.pending;
                  return (
                    <div key={r.id} className="p-3 border border-border rounded-lg cursor-pointer active:bg-muted/50" onClick={() => setSelectedRecord(r)}>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <p className="text-sm font-semibold truncate flex-1">{r.company_name || '-'}</p>
                        <Badge className={sc.className + ' text-[10px]'}>{sc.label}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{r.extracted_data?.adi_soyadi || r.extracted_data?.sigortali_adi || '-'} • {r.policy_type_name || '-'}</p>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xs text-muted-foreground">{formatDate(r.created_date)}</span>
                        <span className="text-xs font-bold text-primary">{formatPrim(getPrimTRY(r))}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-base">
                  <thead>
                    <tr className="border-b-2 border-border">
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Tarih</th>
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Durum</th>
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Şirket</th>
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Şube</th>
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Tür</th>
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Sigortalı</th>
                      <th className="py-3 px-4 text-left text-sm font-bold text-muted-foreground uppercase">Plaka</th>
                      <th className="py-3 px-4 text-right text-sm font-bold text-muted-foreground uppercase">Prim</th>
                      <th className="py-3 px-4 text-center text-sm font-bold text-muted-foreground uppercase">İncele</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {pagedRecords.map(r => {
                      const sc = statusConfig[r.extraction_status] || statusConfig.pending;
                      const data = r.extracted_data || {};
                      const sigortali = data.adi_soyadi || data.sigortali_adi || data.ad_soyad || '-';
                      const plaka = (data.plaka || data.arac_plaka || '-').replace(/\s+/g, '');
                      return (
                        <tr key={r.id} className="hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => setSelectedRecord(r)}>
                          <td className="py-3 px-4 text-sm text-muted-foreground whitespace-nowrap">{formatDate(r.created_date)}</td>
                          <td className="py-3 px-4"><Badge className={sc.className + ' text-[10px]'}>{sc.label}</Badge></td>
                          <td className="py-3 px-4 font-semibold">{r.company_name || '-'}</td>
                          <td className="py-3 px-4 text-muted-foreground">{r.branch_name || '-'}</td>
                          <td className="py-3 px-4">{r.policy_type_name || '-'}</td>
                          <td className="py-3 px-4">{sigortali}</td>
                          <td className="py-3 px-4 font-inter text-base font-extrabold tracking-wide">{plaka}</td>
                          <td className="py-3 px-4 text-right font-bold tabular-nums text-primary">{formatPrim(getPrimTRY(r))}</td>
                          <td className="py-3 px-4 text-center">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); setSelectedRecord(r); }}>
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-border flex-wrap">
                <p className="text-xs text-muted-foreground">
                  {((safePage - 1) * PAGE_SIZE) + 1}-{Math.min(safePage * PAGE_SIZE, filteredRecords.length)} / {filteredRecords.length}
                </p>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs" onClick={() => setCurrentPage(1)} disabled={safePage <= 1}>İlk</Button>
                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={safePage <= 1}>Önceki</Button>
                  <span className="text-xs text-muted-foreground px-2">Sayfa {safePage} / {totalPages}</span>
                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs" onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={safePage >= totalPages}>Sonraki</Button>
                  <Button variant="outline" size="sm" className="h-8 px-2 text-xs" onClick={() => setCurrentPage(totalPages)} disabled={safePage >= totalPages}>Son</Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={typeGroups}
          globalMainTypes={globalMainTypes}
          hideEditableFields
          onClose={() => setSelectedRecord(null)}
          onRefresh={() => {}}
        />
      )}
    </div>
  );
}