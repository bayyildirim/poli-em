import { useState, useEffect, useRef } from 'react';
import useColumnResize from '@/hooks/useColumnResize';
import { base44 } from '@/api/base44Client';
import { Upload, Search, Filter, RefreshCw, FileText, CheckCircle, Clock, AlertCircle, Loader2, Eye, Trash2, ChevronUp, ChevronDown, Settings, X, Plus, GripVertical } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useToast } from '@/components/ui/use-toast';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import UploadModal from '@/components/UploadModal';
import ColumnManagerTable from '@/components/ColumnManagerTable';

const STATUS_CONFIG = {
  completed: { label: 'Tamamlandı', icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-100' },
  processing: { label: 'İşleniyor', icon: Loader2, color: 'text-blue-600', bg: 'bg-blue-100', spin: true },
  pending: { label: 'Bekliyor', icon: Clock, color: 'text-amber-500', bg: 'bg-amber-100' },
  failed: { label: 'Hatalı', icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-100' },
};

export default function Policies() {
  const { toast: toastUi } = useToast();
  const [records, setRecords] = useState([]);
  const [branches, setBranches] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [policyTypes, setPolicyTypes] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterBranch, setFilterBranch] = useState('all');
  const [filterCompany, setFilterCompany] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortField, setSortField] = useState('created_date');
  const [sortDir, setSortDir] = useState('desc');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showUpload, setShowUpload] = useState(false);
  const [processingIds, setProcessingIds] = useState(new Set());
  const [columnGroups, setColumnGroups] = useState(() => {
    try {
      const saved = localStorage.getItem('policiesColumnGroups');
      return saved ? JSON.parse(saved) : {
        'Poliçe No': ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'],
        'BRÜT PRİM': ['prim']
      };
    } catch (e) {
      return {
        'Poliçe No': ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'],
        'BRÜT PRİM': ['prim']
      };
    }
  });

  const [typeGroups, setTypeGroups] = useState(() => {
    try {
      const saved = localStorage.getItem('policiesTypeGroups');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  
  const [visibleColumns, setVisibleColumns] = useState(() => {
    try {
      const saved = localStorage.getItem('policiesVisibleColumns');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const isValid = parsed.every(col => 
            typeof col === 'string' || (typeof col === 'object' && col.label && Array.isArray(col.subColumns))
          );
          if (isValid) return parsed;
        }
      }
    } catch (e) {}

    return [
      'file_name',
      'branch_name',
      'company_name',
      'policy_type_name',
      { label: 'Poliçe No', subColumns: ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'] },
      { label: 'BRÜT PRİM', subColumns: ['prim'] }
    ];
  });
  const [showColumnManager, setShowColumnManager] = useState(false);
  const [showTraining, setShowTraining] = useState(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  // Load settings from DB
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const u = await base44.auth.me();
        if (u) {
          const existing = await base44.entities.UserSettings.filter({ user_email: u.email, page: 'policies' }, '', 1);
          if (existing.length > 0) {
            const settings = existing[0];
            if (settings.visible_columns) setVisibleColumns(settings.visible_columns);
            if (settings.column_groups) setColumnGroups(settings.column_groups);
            if (settings.type_groups) setTypeGroups(settings.type_groups);
          }
        }
      } catch (e) {
        console.error('Settings load error:', e);
      } finally {
        setSettingsLoaded(true);
      }
    };
    loadSettings();
  }, []);

  // Save settings to DB and localStorage
  useEffect(() => {
    if (!settingsLoaded) return;
    
    const saveSettings = async () => {
      try {
        const u = await base44.auth.me();
        if (u) {
          const existing = await base44.entities.UserSettings.filter({ user_email: u.email, page: 'policies' }, '', 1);
          const data = { user_email: u.email, page: 'policies', visible_columns: visibleColumns, column_groups: columnGroups, type_groups: typeGroups };
          
          if (existing.length > 0) {
            await base44.entities.UserSettings.update(existing[0].id, data);
          } else {
            await base44.entities.UserSettings.create(data);
          }
          console.log('Settings saved');
          toast.success('Ayarlar kaydedildi', { duration: 4000 });
        }
      } catch (e) {
        console.error('Settings save error:', e);
        toast.error('Ayarlar kaydedilemedi', { duration: 4000 });
      }
    };
    
    saveSettings();
    // Also keep localStorage as backup
    localStorage.setItem('policiesVisibleColumns', JSON.stringify(visibleColumns));
    localStorage.setItem('policiesColumnGroups', JSON.stringify(columnGroups));
    localStorage.setItem('policiesTypeGroups', JSON.stringify(typeGroups));
  }, [visibleColumns, columnGroups, typeGroups, settingsLoaded]);

  const closeColumnManager = async () => {
    try {
      const u = await base44.auth.me();
      if (u) {
        const existing = await base44.entities.UserSettings.filter({ user_email: u.email, page: 'policies' }, '', 1);
        const data = { user_email: u.email, page: 'policies', visible_columns: visibleColumns, column_groups: columnGroups, type_groups: typeGroups };
        
        if (existing.length > 0) {
          await base44.entities.UserSettings.update(existing[0].id, data);
        } else {
          await base44.entities.UserSettings.create(data);
        }
      }
    } catch (e) {
      console.error('Save error:', e);
    }
    setShowColumnManager(false);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [u, b, c, pt, r] = await Promise.all([
        base44.auth.me(),
        base44.entities.Branch.list(),
        base44.entities.Company.list(),
        base44.entities.PolicyType.list(),
        base44.entities.PolicyRecord.list('-created_date', 500),
      ]);
      setUser(u);
      setBranches(b);
      setCompanies(c);
      setPolicyTypes(pt);
      setRecords(r);
    } catch (error) {
      console.error('Load error:', error);
      if (error.message?.includes('Rate limit')) {
        toast.error('Çok hızlı istek yapılıyor, lütfen bir süre bekleyin');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // Poll for processing records every 15 seconds
    const interval = setInterval(async () => {
      try {
        const fresh = await base44.entities.PolicyRecord.list('-created_date', 500);
        setRecords(fresh);
      } catch (error) {
        console.error('Poll error:', error);
        // Skip silently on rate limit
      }
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleRetry = async (record) => {
    if (processingIds.has(record.id)) {
      toast.error('Bu kayıt zaten işleniyor');
      return;
    }
    setProcessingIds(prev => new Set([...prev, record.id]));
    try {
      await base44.entities.PolicyRecord.update(record.id, { extraction_status: 'pending' });
      await base44.functions.invoke('extractPdfData', {
        record_id: record.id,
        file_url: record.file_url,
        policy_type_id: record.policy_type_id,
      });
      toast.success('Yeniden işleme başlatıldı');
      // Small delay before polling to avoid rate limit
      setTimeout(() => loadData(), 2000);
    } catch (e) {
      toast.error('Hata: ' + e.message);
      setProcessingIds(prev => { const s = new Set(prev); s.delete(record.id); return s; });
    }
  };

  const handleDelete = async (record) => {
    if (!confirm('Bu kaydı silmek istediğinize emin misiniz?')) return;
    await base44.entities.PolicyRecord.delete(record.id);
    toast.success('Kayıt silindi');
    loadData();
  };

  // Build a set of matching policy_type_ids for the type filter
  // filterType can be: 'all', 'group:GroupName', or a policy_type_id
  const matchingTypeIds = (() => {
    if (filterType === 'all') return null;
    if (filterType.startsWith('group:')) {
      const groupName = filterType.slice(6);
      const groupTypeNames = typeGroups[groupName] || [];
      return new Set(policyTypes.filter(pt => groupTypeNames.includes(pt.name)).map(pt => pt.id));
    }
    if (filterType.startsWith('name:')) {
      const typeName = filterType.slice(5);
      return new Set(policyTypes.filter(pt => pt.name === typeName).map(pt => pt.id));
    }
    return new Set([filterType]);
  })();

  const filteredAndSorted = records
    .filter(r => {
      if (filterBranch !== 'all' && r.branch_id !== filterBranch) return false;
      if (filterCompany !== 'all' && r.company_id !== filterCompany) return false;
      if (matchingTypeIds && !matchingTypeIds.has(r.policy_type_id)) return false;
      if (filterStatus !== 'all' && r.extraction_status !== filterStatus) return false;
      if (search) {
        const s = search.toLowerCase();
        const data = r.extracted_data || {};
        const matchedInData = Object.values(data).some(v =>
          String(v).toLowerCase().includes(s)
        );
        if (
          !r.file_name?.toLowerCase().includes(s) &&
          !r.branch_name?.toLowerCase().includes(s) &&
          !r.company_name?.toLowerCase().includes(s) &&
          !r.policy_type_name?.toLowerCase().includes(s) &&
          !matchedInData
        ) return false;
      }
      return true;
    })
    .sort((a, b) => {
      let av = a[sortField] || '';
      let bv = b[sortField] || '';
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

  // Collect all unique keys from extracted_data with type info
   const allDataKeys = [];
   const fieldMap = {};
   const policeNoVariants = ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];

   policyTypes.forEach(pt => {
     if (pt.extraction_fields) {
       pt.extraction_fields.forEach(f => {
         // Merge police_no variants into single police_no
         const key = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
         if (!fieldMap[key]) {
           fieldMap[key] = { key: key, label: key === 'police_no' ? 'Poliçe No' : f.label, type: f.type };
         }
       });
     }
   });

   if (filterType !== 'all' && !filterType.startsWith('group:') && !filterType.startsWith('name:')) {
     const pt = policyTypes.find(p => p.id === filterType);
     if (pt?.extraction_fields) {
       pt.extraction_fields.forEach(f => {
         const key = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
         if (!allDataKeys.find(ak => ak.key === key)) {
           allDataKeys.push({ key: key, label: key === 'police_no' ? 'Poliçe No' : f.label, type: f.type });
         }
       });
     }
   } else if (filterType.startsWith('group:')) {
     const groupName = filterType.slice(6);
     const groupTypeNames = typeGroups[groupName] || [];
     const groupTypes = policyTypes.filter(pt => groupTypeNames.includes(pt.name));
     groupTypes.forEach(pt => {
       if (pt?.extraction_fields) {
         pt.extraction_fields.forEach(f => {
           const key = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
           if (!allDataKeys.find(ak => ak.key === key)) {
             allDataKeys.push({ key: key, label: key === 'police_no' ? 'Poliçe No' : f.label, type: f.type });
           }
         });
       }
     });
   } else if (filterType.startsWith('name:')) {
     const typeName = filterType.slice(5);
     const pt = policyTypes.find(p => p.name === typeName);
     if (pt?.extraction_fields) {
       pt.extraction_fields.forEach(f => {
         const key = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
         if (!allDataKeys.find(ak => ak.key === key)) {
           allDataKeys.push({ key: key, label: key === 'police_no' ? 'Poliçe No' : f.label, type: f.type });
         }
       });
     }
   } else {
     Object.values(fieldMap).forEach(f => allDataKeys.push(f));
   }

  const { colWidths, onMouseDown } = useColumnResize({
    file_name: 160, branch_name: 100, company_name: 110, policy_type_name: 90,
    durum: 90, tarih: 85, actions: 80,
  });

  const ResizeHandle = ({ colKey }) => (
    <span
      onMouseDown={(e) => onMouseDown(colKey, e)}
      className="absolute right-0 top-0 h-full w-2 cursor-col-resize flex items-center justify-center opacity-0 group-hover:opacity-100 hover:opacity-100 transition-opacity"
      style={{ userSelect: 'none' }}
    >
      <span className="w-px h-4 bg-border" />
    </span>
  );

  const SortIcon = ({ field }) => {
    if (sortField !== field) return <ChevronUp className="w-3 h-3 opacity-20" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-3 h-3 text-primary" />
      : <ChevronDown className="w-3 h-3 text-primary" />;
  };

  // Convert record's brüt_prim to TRY using kur field
  const getPrimTRY = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    return prim * kur;
  };

  // Calculate total premium from filtered records (TRY equivalent) — includes 0 and negative
  const totalPremium = filteredAndSorted.reduce((sum, r) => {
    const rawPrim = r.extracted_data?.['brüt_prim'];
    if (rawPrim === null || rawPrim === undefined || rawPrim === '') return sum;
    return sum + getPrimTRY(r);
  }, 0);

  const statusCounts = {
    completed: filteredAndSorted.filter(r => r.extraction_status === 'completed').length,
    pending: filteredAndSorted.filter(r => r.extraction_status === 'pending').length,
    processing: filteredAndSorted.filter(r => r.extraction_status === 'processing').length,
    failed: filteredAndSorted.filter(r => r.extraction_status === 'failed').length,
  };

  return (
    <div className="p-6 space-y-4 max-w-full">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Poliçeler</h1>
          <p className="text-muted-foreground text-sm mt-1">{filteredAndSorted.length} kayıt</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={loadData}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Yenile
          </Button>
          {(user?.role === 'admin' || user?.role === 'operator') && (
            <Button size="sm" onClick={() => setShowUpload(true)}>
              <Upload className="w-4 h-4 mr-2" />
              PDF Yükle
            </Button>
          )}
        </div>
      </div>

      {/* Total Premium */}
      <Card className="border-0 shadow-sm bg-gradient-to-r from-primary/5 to-primary/10">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-muted-foreground text-sm">Toplam Brüt Prim</p>
              <div className="text-3xl font-bold text-primary mt-1">
                {loading ? <Loader2 className="w-6 h-6 animate-spin text-primary mt-1" /> : `${new Intl.NumberFormat('tr-TR').format(totalPremium)} TL`}
              </div>
            </div>
            <div className="text-right">
              <p className="text-muted-foreground text-sm">Filtrelenen Kayıtlar</p>
              <div className="text-2xl font-semibold text-foreground mt-1 flex justify-end">{loading ? <Loader2 className="w-5 h-5 animate-spin" /> : filteredAndSorted.length}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 mt-4 pt-4 border-t border-primary/10">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-green-100/50 text-green-700">
              <CheckCircle className="w-4 h-4" />
              <span className="text-sm font-medium">Tamamlandı: {loading ? '-' : statusCounts.completed}</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100/50 text-amber-600">
              <Clock className="w-4 h-4" />
              <span className="text-sm font-medium">Bekliyor: {loading ? '-' : statusCounts.pending}</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-100/50 text-blue-600">
              <Loader2 className={`w-4 h-4 ${statusCounts.processing > 0 ? 'animate-spin' : ''}`} />
              <span className="text-sm font-medium">İşleniyor: {loading ? '-' : statusCounts.processing}</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-100/50 text-red-600">
              <AlertCircle className="w-4 h-4" />
              <span className="text-sm font-medium">Hatalı: {loading ? '-' : statusCounts.failed}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sync to DB Button */}
      <Card className="border-0 shadow-sm bg-blue-50 border border-blue-200">
          <CardContent className="p-4 flex items-center justify-between">
            <p className="text-sm text-blue-900">Sütun ayarlarını veritabanına kaydet</p>
            <Button
              size="sm"
              onClick={() => {
                base44.auth.me().then(u => {
                  console.log('User:', u);
                  if (u) {
                    base44.entities.UserSettings.filter({ user_email: u.email, page: 'policies' }, '', 1).then(existing => {
                      console.log('Existing settings:', existing);
                      const data = { user_email: u.email, page: 'policies', visible_columns: visibleColumns, column_groups: columnGroups, type_groups: typeGroups };
                      if (existing.length > 0) {
                        base44.entities.UserSettings.update(existing[0].id, data).then(() => {
                          console.log('Updated');
                          toast.success('Ayarlar güncellendi');
                        }).catch(e => {
                          console.error('Update error:', e);
                          toast.error('Güncelleme hatası: ' + e.message);
                        });
                      } else {
                        base44.entities.UserSettings.create(data).then(() => {
                          console.log('Created');
                          toast.success('Ayarlar kaydedildi');
                        }).catch(e => {
                          console.error('Create error:', e);
                          toast.error('Kayıt hatası: ' + e.message);
                        });
                      }
                    }).catch(e => {
                      console.error('Filter error:', e);
                      toast.error('Sorgu hatası: ' + e.message);
                    });
                  }
                }).catch(e => {
                  console.error('Auth error:', e);
                  toast.error('Auth hatası: ' + e.message);
                });
              }}
              className="bg-blue-600 hover:bg-blue-700"
            >
              Şimdi Kaydet
            </Button>
          </CardContent>
        </Card>

      {/* Filters & Column Manager */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Ara..."
                className="pl-9"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Select value={filterBranch} onValueChange={setFilterBranch}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Şube" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Şubeler</SelectItem>
                {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterCompany} onValueChange={setFilterCompany}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Şirket" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Şirketler</SelectItem>
                {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Poliçe Türü" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Türler</SelectItem>
                {/* Type Groups */}
                {Object.keys(typeGroups || {}).length > 0 && (
                  <>
                    {Object.keys(typeGroups).map(groupName => (
                      <SelectItem key={`group:${groupName}`} value={`group:${groupName}`}>
                        📁 {groupName}
                      </SelectItem>
                    ))}
                    <hr className="my-1" />
                  </>
                )}
                {/* Individual Types */}
                {policyTypes
                  .reduce((acc, pt) => {
                    if (!acc.find(p => p.name === pt.name)) acc.push(pt);
                    return acc;
                  }, [])
                  .map(pt => (
                  <SelectItem key={pt.id} value={`name:${pt.name}`}>
                    {pt.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Durum" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Durumlar</SelectItem>
                <SelectItem value="completed">Tamamlandı</SelectItem>
                <SelectItem value="pending">Bekliyor</SelectItem>
                <SelectItem value="processing">İşleniyor</SelectItem>
                <SelectItem value="failed">Hatalı</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowColumnManager(true)}
              className="gap-2"
            >
              <Settings className="w-4 h-4" />
              Sütunlar
            </Button>
            </div>
            </CardContent>
            </Card>

            {/* Column Manager Modal */}
            {showColumnManager && (
              <Dialog open={showColumnManager} onOpenChange={closeColumnManager}>
                <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Sütunları Yönet</DialogTitle>
                  </DialogHeader>
                  <ColumnManagerTable 
                    columnGroups={columnGroups}
                    allDataKeys={allDataKeys}
                    visibleColumns={visibleColumns}
                    onGroupsChange={setColumnGroups}
                    onColumnsChange={setVisibleColumns}
                    typeGroups={typeGroups}
                    allPolicyTypes={policyTypes}
                    onTypeGroupsChange={setTypeGroups}
                  />
                </DialogContent>
              </Dialog>
            )}

            {/* Training Modal */}
            {showTraining && (
            <Dialog open={!!showTraining} onOpenChange={() => setShowTraining(null)}>
            <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Sistem Eğitimi: {showTraining.label}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Bu alan ({showTraining.label}) PDF'lerde bulunamadığında, aşağıdaki örnekleri işaretleyerek sistemin bu alanı tanıması için yardımcı olabilirsiniz.
              </p>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {filteredAndSorted.filter(r => r.extracted_data && r.extracted_data[showTraining.key] === undefined).slice(0, 5).map(r => (
                  <div key={r.id} className="p-3 border border-border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors">
                    <div className="text-sm font-medium">{r.file_name}</div>
                    <div className="text-xs text-muted-foreground mt-1">Kayıt ID: {r.id}</div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => setSelectedRecord(r)}
                    >
                      PDF'yi Aç
                    </Button>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground italic">
                PDF'yi açtığınızda, {showTraining.label} alanı için değeri bulup işaretleyebilirsiniz.
              </p>
            </div>
            </DialogContent>
            </Dialog>
            )}

      {/* Table */}
      <Card className="border-0 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="text-xs policies-table" style={{ tableLayout: 'fixed', width: 'max-content', minWidth: '100%' }}>
            <thead className="bg-muted/50 border-b border-border sticky top-0">
              <tr>
                {visibleColumns.find(c => c === 'file_name') && (
                  <th className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground cursor-pointer hover:text-foreground" style={{ width: colWidths.file_name, minWidth: 50 }} onClick={() => handleSort('file_name')}>
                    <div className="flex items-center gap-1">Dosya <SortIcon field="file_name" /></div>
                    <ResizeHandle colKey="file_name" />
                  </th>
                )}
                {visibleColumns.find(c => c === 'branch_name') && (
                  <th className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground cursor-pointer hover:text-foreground" style={{ width: colWidths.branch_name, minWidth: 50 }} onClick={() => handleSort('branch_name')}>
                    <div className="flex items-center gap-1">Şube <SortIcon field="branch_name" /></div>
                    <ResizeHandle colKey="branch_name" />
                  </th>
                )}
                {visibleColumns.find(c => c === 'company_name') && (
                  <th className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground cursor-pointer hover:text-foreground" style={{ width: colWidths.company_name, minWidth: 50 }} onClick={() => handleSort('company_name')}>
                    <div className="flex items-center gap-1">Şirket <SortIcon field="company_name" /></div>
                    <ResizeHandle colKey="company_name" />
                  </th>
                )}
                {visibleColumns.find(c => c === 'policy_type_name') && (
                  <th className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground cursor-pointer hover:text-foreground" style={{ width: colWidths.policy_type_name, minWidth: 50 }} onClick={() => handleSort('policy_type_name')}>
                    <div className="flex items-center gap-1">Tür <SortIcon field="policy_type_name" /></div>
                    <ResizeHandle colKey="policy_type_name" />
                  </th>
                )}
                {visibleColumns.filter(col => typeof col === 'object').map(col => (
                  <th key={col.label} className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground" style={{ width: colWidths[col.label] || 120, minWidth: 50 }}>
                    {col.label}
                    <ResizeHandle colKey={col.label} />
                  </th>
                ))}

                <th className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground" style={{ width: colWidths.durum, minWidth: 50 }}>
                  Durum
                  <ResizeHandle colKey="durum" />
                </th>
                <th className="relative group text-left py-1.5 px-3 font-medium text-muted-foreground cursor-pointer hover:text-foreground" style={{ width: colWidths.tarih, minWidth: 50 }} onClick={() => handleSort('created_date')}>
                  <div className="flex items-center gap-1">Tarih <SortIcon field="created_date" /></div>
                  <ResizeHandle colKey="tarih" />
                </th>
                <th className="py-1.5 px-3" style={{ width: colWidths.actions }}></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={100} className="py-16 text-center text-muted-foreground">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
                    <p>Veriler yükleniyor...</p>
                  </td>
                </tr>
              ) : filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={100} className="py-16 text-center text-muted-foreground">
                    <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>Kayıt bulunamadı</p>
                  </td>
                </tr>
              ) : filteredAndSorted.map(r => {
                const status = STATUS_CONFIG[r.extraction_status] || STATUS_CONFIG.pending;
                const StatusIcon = status.icon;
                return (
                  <tr key={r.id} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                    {visibleColumns.find(c => c === 'file_name') && (
                       <td className="py-1.5 px-3">
                         <div className="flex items-center gap-1.5">
                           <FileText className="w-3 h-3 text-muted-foreground shrink-0" />
                           <span className="text-muted-foreground">{r.file_name || 'Adsız'}</span>
                         </div>
                       </td>
                     )}
                    {visibleColumns.find(c => c === 'branch_name') && (
                      <td className="py-1.5 px-3">
                        <span className="font-medium">{r.branch_name || '-'}</span>
                      </td>
                    )}
                    {visibleColumns.find(c => c === 'company_name') && (
                      <td className="py-1.5 px-3 text-muted-foreground">{r.company_name || '-'}</td>
                    )}
                    {visibleColumns.find(c => c === 'policy_type_name') && (
                      <td className="py-1.5 px-3">
                            <Badge variant="secondary" className="text-xs">
                              {Object.entries(typeGroups || {}).find(([, types]) => types.some(t => t.toLowerCase() === r.policy_type_name?.toLowerCase()))?.[0] || r.policy_type_name || '-'}
                            </Badge>
                          </td>
                    )}
                    {visibleColumns.filter(col => typeof col === 'object').map(group => {
                        const isPrimGroup = group.subColumns.some(sc => sc.includes('prim') || sc.includes('brut'));
                        const values = group.subColumns.map(subCol => r.extracted_data?.[subCol]).filter(v => v != null);
                        let displayValue = values.length > 0 ? String(values[0]) : "—";
                        let isNumber = false;

                        if (isPrimGroup) {
                          const primTRY = getPrimTRY(r);
                          const paraBirimi = r.extracted_data?.['para_birimi'];
                          const rawPrim = r.extracted_data?.['brüt_prim'];
                          const hasPrimData = rawPrim !== null && rawPrim !== undefined && rawPrim !== '';
                          if (hasPrimData) {
                            displayValue = new Intl.NumberFormat('tr-TR').format(primTRY) + ' TL';
                          } else {
                            displayValue = "—";
                          }
                          isNumber = true;
                        } else if (values.length > 0 && typeof values[0] === 'number') {
                          displayValue = new Intl.NumberFormat('tr-TR').format(values[0]);
                          isNumber = true;
                        } else if (values.length > 0 && typeof values[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(values[0])) {
                          try {
                            const date = new Date(values[0]);
                            const day = String(date.getDate()).padStart(2, '0');
                            const month = String(date.getMonth() + 1).padStart(2, '0');
                            const year = date.getFullYear();
                            displayValue = `${day}-${month}-${year}`;
                          } catch {
                            displayValue = displayValue.substring(0, 50);
                          }
                        } else {
                          displayValue = values.length > 0 ? displayValue.substring(0, 50) : "—";
                        }

                        const rawParaBirimi = isPrimGroup ? r.extracted_data?.['para_birimi'] : null;
                        const paraBirimi = rawParaBirimi ? String(rawParaBirimi).trim().toUpperCase() : null;
                        const showCurrency = paraBirimi && !['TRY', 'TL', 'TR'].includes(paraBirimi);

                        return (
                          <td key={group.label} className={`py-1.5 px-3 ${isNumber ? 'text-right' : ''}`}>
                            <span
                              className={`block ${isPrimGroup && displayValue !== '—' ? 'font-semibold text-foreground text-sm' : ''} ${!isNumber ? 'max-w-[120px] break-words whitespace-normal line-clamp-2' : ''} ${values.length === 0 && !isPrimGroup ? "text-muted-foreground/40" : ""}`}
                              title={values.length > 0 ? String(values[0]) : undefined}
                            >
                              {displayValue}
                              {showCurrency && <span className="ml-1 text-xs text-blue-500 font-semibold">({paraBirimi})</span>}
                            </span>
                          </td>
                        );
                      })}

                    <td className="py-1.5 px-3">
                      <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${status.bg} ${status.color}`}>
                        <StatusIcon className={`w-3 h-3 ${status.spin ? 'animate-spin' : ''}`} />
                        {status.label}
                      </div>
                    </td>
                    <td className="py-1.5 px-3 text-muted-foreground whitespace-nowrap">
                      {r.created_date ? (() => {
                        const date = new Date(r.created_date);
                        const day = String(date.getDate()).padStart(2, '0');
                        const month = String(date.getMonth() + 1).padStart(2, '0');
                        const year = date.getFullYear();
                        return `${day}-${month}-${year}`;
                      })() : '-'}
                    </td>
                    <td className="py-1.5 px-3">
                      <div className="flex items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setSelectedRecord(r)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        {(user?.role === 'admin' || user?.role === 'operator') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => handleRetry(r)}
                            disabled={processingIds.has(r.id)}
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${processingIds.has(r.id) ? 'animate-spin' : ''}`} />
                          </Button>
                        )}
                        {user?.role === 'admin' && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-500 hover:text-red-600"
                            onClick={() => handleDelete(r)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          onClose={() => setSelectedRecord(null)}
        />
      )}

      {showUpload && (
        <UploadModal
          branches={branches}
          companies={companies}
          policyTypes={policyTypes}
          user={user}
          onClose={() => { setShowUpload(false); loadData(); }}
        />
      )}
    </div>
  );
}