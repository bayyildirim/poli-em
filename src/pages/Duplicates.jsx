import { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2, RefreshCw, Copy, ArrowRight, Eye, Trash2, ArrowLeft, Recycle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import PendingDuplicatesPanel from '@/components/policies/PendingDuplicatesPanel';
import { useNavigate } from 'react-router-dom';

const ORIGINAL_ID_RE = /Mükerrer Kayıt:\s*([a-zA-Z0-9_-]+)/;
const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const buildFullPath = (r, branchById) => {
  if (!r) return '';
  const root = branchById?.get(r.branch_id)?.folder_paths?.[0];
  const rootPart = root ? `${String(root).replace(/[/\\]+$/, '')}\\` : '';
  if (r.folder_path) {
    const fp = r.folder_path.replace(/^[/\\]+|[/\\]+$/g, '');
    const isAbsolute = /^[a-zA-Z]:/.test(r.folder_path) || r.folder_path.startsWith('\\\\') || (root && fp.toLowerCase().startsWith(String(root).replace(/[/\\]+$/, '').toLowerCase()));
    return `${isAbsolute ? '' : rootPart}${fp}\\${r.file_name || ''}`;
  }
  return `${rootPart}(klasör bilgisi yok)\\${r.file_name || ''}`;
};

const getOriginalId = (r) => {
  const match = String(r.extraction_error || '').match(ORIGINAL_ID_RE);
  return match ? match[1] : null;
};

export default function Duplicates() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filterYear, setFilterYear] = useState('all');
  const [filterMonth, setFilterMonth] = useState('all');
  const [filterBranch, setFilterBranch] = useState('all');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [requeueLoading, setRequeueLoading] = useState(false);

  const { data: allRecords = [], isLoading: loading } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });
  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list(null, 1000) });
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list(null, 1000) });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list(null, 1000) });

  const loadData = async () => {
    await queryClient.invalidateQueries({ queryKey: ['policyRecords'] });
  };

  const duplicates = useMemo(() => allRecords.filter(r => r.extraction_status === 'duplicate'), [allRecords]);

  const recordMap = useMemo(() => new Map(allRecords.map(r => [r.id, r])), [allRecords]);

  const branchById = useMemo(() => new Map(branches.map(b => [b.id, b])), [branches]);

  const orphanCount = useMemo(() => {
    return duplicates.filter(r => {
      const originalId = getOriginalId(r);
      return originalId && !recordMap.has(originalId);
    }).length;
  }, [duplicates, recordMap]);

  const handleRequeueOrphans = async () => {
    if (!window.confirm(`Orijinali silinmiş ${orphanCount} mükerrer kayıt yeniden işlemeye alınacak (pending durumuna çekilecek). Devam edilsin mi?`)) return;
    setRequeueLoading(true);
    try {
      const res = await base44.functions.invoke('requeueOrphanDuplicates', {});
      toast.success(`${res.data.requeued} kayıt yeniden işlemeye alındı${res.data.failed ? ` (${res.data.failed} başarısız)` : ''}`);
      await loadData();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setRequeueLoading(false);
    }
  };

  const availableBranches = useMemo(() => {
    const branchIds = new Set();
    duplicates.forEach(r => { if (r.branch_id) branchIds.add(r.branch_id); });
    return branches
      .filter(b => branchIds.has(b.id))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'tr'));
  }, [duplicates, branches]);

  const availableYears = useMemo(() => {
    const years = new Set();
    duplicates.forEach(r => {
      if (r.created_date) {
        const y = new Date(r.created_date).getFullYear();
        if (!isNaN(y)) years.add(y);
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [duplicates]);

  const filtered = useMemo(() => {
    return duplicates.filter(r => {
      if (filterBranch !== 'all' && r.branch_id !== filterBranch) return false;
      if (filterYear !== 'all' || filterMonth !== 'all') {
        if (!r.created_date) return false;
        const d = new Date(r.created_date);
        if (isNaN(d.getTime())) return false;
        if (filterYear !== 'all' && d.getFullYear() !== Number(filterYear)) return false;
        if (filterMonth !== 'all' && d.getMonth() !== Number(filterMonth)) return false;
      }
      return true;
    });
  }, [duplicates, filterBranch, filterYear, filterMonth]);

  const handleDelete = async (record) => {
    if (!window.confirm(`"${record.file_name}" mükerrer kaydı silinecek. Emin misiniz?`)) return;
    setDeletingId(record.id);
    try {
      await base44.entities.PolicyRecord.delete(record.id);
      queryClient.setQueryData(['policyRecords'], (prev = []) => prev.filter(r => r.id !== record.id));
      toast.success('Mükerrer kayıt silindi');
    } catch (e) {
      toast.error('Silme hatası: ' + e.message);
    } finally {
      setDeletingId(null);
    }
  };

  const copyAll = () => {
    const text = filtered.map(r => {
      const original = recordMap.get(getOriginalId(r));
      const originalPath = original ? buildFullPath(original, branchById) : '(orijinal bulunamadı)';
      return `${r.branch_name || 'Yok'} | MÜKERRER: ${buildFullPath(r, branchById)}\n  → ORİJİNAL: ${originalPath}`;
    }).join('\n\n');
    navigator.clipboard.writeText(text);
    toast.success(`${filtered.length} kayıt panoya kopyalandı`);
  };

  const resetFilters = () => {
    setFilterYear('all');
    setFilterMonth('all');
    setFilterBranch('all');
  };

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-full">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/policies')}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-lg md:text-3xl lg:text-4xl font-bold text-foreground">Mükerrer Kayıtlar</h1>
            <p className="text-muted-foreground text-[10px] md:text-sm mt-0.5">
              {loading ? 'Yükleniyor...' : `${filtered.length} mükerrer kayıt (toplam ${duplicates.length})`}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Yenile
          </Button>
          <Button variant="outline" size="sm" onClick={copyAll} disabled={filtered.length === 0}>
            <Copy className="w-4 h-4 mr-2" />
            Tümünü Kopyala
          </Button>
          {orphanCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleRequeueOrphans}
              disabled={requeueLoading}
              className="border-orange-200 text-orange-700 hover:bg-orange-50"
              title="Orijinal kaydı silinmiş mükerrerleri yeniden işlemeye al"
            >
              {requeueLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Recycle className="w-4 h-4 mr-2" />}
              Yetimleri Yeniden İşle ({orphanCount})
            </Button>
          )}
        </div>
      </div>

      {/* Onay bekleyen olası mükerrerler */}
      <PendingDuplicatesPanel
        records={allRecords}
        onView={setSelectedRecord}
        onDelete={async (rec) => {
          await base44.entities.PolicyRecord.delete(rec.id);
          queryClient.setQueryData(['policyRecords'], (prev = []) => prev.filter(r => r.id !== rec.id));
          toast.success('Mükerrer kayıt silindi');
        }}
      />

      {/* Filters */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-3 md:p-4">
          <div className="flex flex-wrap gap-2 md:gap-3 items-end">
            <Select value={filterYear} onValueChange={setFilterYear}>
              <SelectTrigger className="w-full md:w-32 h-9 text-sm">
                <SelectValue placeholder="Yıl" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Yıllar</SelectItem>
                {availableYears.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterMonth} onValueChange={setFilterMonth}>
              <SelectTrigger className="w-full md:w-36 h-9 text-sm">
                <SelectValue placeholder="Ay" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Aylar</SelectItem>
                {MONTHS_TR.map((m, i) => <SelectItem key={i} value={String(i)}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterBranch} onValueChange={setFilterBranch}>
              <SelectTrigger className="w-full md:w-48 h-9 text-sm">
                <SelectValue placeholder="Şube" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Şubeler</SelectItem>
                {availableBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={resetFilters} className="h-9">
              Sıfırla
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* List */}
      <Card className="border border-slate-200 shadow-sm">
        <CardContent className="p-0">
          {loading ? (
            <div className="py-16 text-center text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
              <p className="text-sm">Yükleniyor...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground text-sm">
              Filtrelere uyan mükerrer kayıt yok.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
              {filtered.map(r => {
                const originalId = getOriginalId(r);
                const original = originalId ? recordMap.get(originalId) : null;
                const fullPath = buildFullPath(r, branchById);
                const originalPath = original ? buildFullPath(original, branchById) : null;
                const policeNo = r.extracted_data?.police_no || r.extracted_data?.policeno || r.extracted_data?.yenileme_no || '';
                const sigortali = r.extracted_data?.adi_soyadi || r.extracted_data?.sigortali_adi || r.extracted_data?.ad_soyad || '';
                const createdDate = r.created_date ? new Date(r.created_date).toLocaleDateString('tr-TR') : '';

                return (
                  <div key={r.id} className="px-4 py-3 text-xs hover:bg-slate-50">
                    {(policeNo || sigortali || createdDate) && (
                      <div className="mb-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
                        {createdDate && <span>Tarih: <span className="font-semibold text-slate-700">{createdDate}</span></span>}
                        {policeNo && <span>Poliçe No: <span className="font-semibold text-slate-700">{policeNo}</span></span>}
                        {sigortali && <span>Sigortalı: <span className="font-semibold text-slate-700">{sigortali}</span></span>}
                      </div>
                    )}
                    {/* Mükerrer */}
                    <div className="flex items-start gap-2">
                      <span className="font-semibold text-red-600 shrink-0 min-w-[90px] text-[10px] uppercase tracking-wide">Mükerrer</span>
                      <span className="font-semibold text-slate-700 shrink-0 min-w-[110px]">{r.branch_name || '—'}</span>
                      <span className="text-slate-700 break-all flex-1 font-mono">{fullPath}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(r)}
                        className="text-slate-400 hover:text-blue-600 shrink-0"
                        title="Mükerrer kaydı aç"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => { navigator.clipboard.writeText(fullPath); toast.success('Yol kopyalandı'); }}
                        className="text-slate-400 hover:text-slate-700 shrink-0"
                        title="Bu yolu kopyala"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r)}
                        disabled={deletingId === r.id}
                        className="text-slate-400 hover:text-red-600 shrink-0 disabled:opacity-50"
                        title="Mükerrer kaydı sil"
                      >
                        {deletingId === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {/* Orijinal */}
                    <div className="flex items-start gap-2 mt-1.5">
                      <span className="font-semibold text-green-700 shrink-0 min-w-[90px] text-[10px] uppercase tracking-wide flex items-center gap-1">
                        <ArrowRight className="w-3 h-3" /> Orijinal
                      </span>
                      {original ? (
                        <>
                          <span className="font-semibold text-slate-700 shrink-0 min-w-[110px]">{original.branch_name || '—'}</span>
                          <span className="text-slate-600 break-all flex-1 font-mono">{originalPath}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(original)}
                            className="text-slate-400 hover:text-blue-600 shrink-0"
                            title="Orijinal kaydı aç"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => { navigator.clipboard.writeText(originalPath); toast.success('Yol kopyalandı'); }}
                            className="text-slate-400 hover:text-slate-700 shrink-0"
                            title="Bu yolu kopyala"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <span className="text-slate-400 italic flex-1">
                          {originalId ? `Orijinal kayıt bulunamadı (ID: ${originalId})` : 'Eşleşen orijinal kayıt bilgisi yok'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={{}}
          globalMainTypes={[]}
          onClose={() => setSelectedRecord(null)}
          onRefresh={loadData}
        />
      )}
    </div>
  );
}