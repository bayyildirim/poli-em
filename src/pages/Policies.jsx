import { useState, useEffect, useRef } from 'react';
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
import PolicyDetailModal from '@/components/PolicyDetailModal';
import UploadModal from '@/components/UploadModal';

const STATUS_CONFIG = {
  completed: { label: 'Tamamlandı', icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-100' },
  processing: { label: 'İşleniyor', icon: Loader2, color: 'text-blue-600', bg: 'bg-blue-100', spin: true },
  pending: { label: 'Bekliyor', icon: Clock, color: 'text-amber-500', bg: 'bg-amber-100' },
  failed: { label: 'Hatalı', icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-100' },
};

export default function Policies() {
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
    const saved = localStorage.getItem('policiesColumnGroups');
    return saved ? JSON.parse(saved) : {
      'Poliçe No': ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'],
      'BRÜT PRİM': ['prim']
    };
  });
  
  const [visibleColumns, setVisibleColumns] = useState(() => {
    const saved = localStorage.getItem('policiesVisibleColumns');
    if (saved) return JSON.parse(saved);
    
    const groups = {
      'Poliçe No': ['police_no', 'yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'],
      'BRÜT PRİM': ['prim']
    };
    
    return [
      'file_name',
      'branch_name',
      'company_name',
      'policy_type_name',
      { label: 'Poliçe No', subColumns: groups['Poliçe No'] },
      { label: 'BRÜT PRİM', subColumns: groups['BRÜT PRİM'] }
    ];
  });
  const [showColumnManager, setShowColumnManager] = useState(false);
  const [showTraining, setShowTraining] = useState(null);
  const [newColumnName, setNewColumnName] = useState('');
  const [newSubColumnName, setNewSubColumnName] = useState('');
  const [editingGroupName, setEditingGroupName] = useState(null);

  useEffect(() => {
    localStorage.setItem('policiesVisibleColumns', JSON.stringify(visibleColumns));
    localStorage.setItem('policiesColumnGroups', JSON.stringify(columnGroups));
  }, [visibleColumns, columnGroups]);

  const closeColumnManager = () => {
    setShowColumnManager(false);
  };

  const loadData = async () => {
    const [r, b, c, pt, u] = await Promise.all([
      base44.entities.PolicyRecord.list('-created_date', 500),
      base44.entities.Branch.list(),
      base44.entities.Company.list(),
      base44.entities.PolicyType.list(),
      base44.auth.me(),
    ]);
    setRecords(r);
    setBranches(b);
    setCompanies(c);
    setPolicyTypes(pt);
    setUser(u);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
    // Poll for processing records
    const interval = setInterval(async () => {
      const fresh = await base44.entities.PolicyRecord.list('-created_date', 500);
      setRecords(fresh);
    }, 8000);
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
    if (processingIds.has(record.id)) return;
    setProcessingIds(prev => new Set([...prev, record.id]));
    await base44.entities.PolicyRecord.update(record.id, { extraction_status: 'pending' });
    try {
      await base44.functions.invoke('extractPdfData', {
        record_id: record.id,
        file_url: record.file_url,
        policy_type_id: record.policy_type_id,
      });
      toast.success('Yeniden işleme başlatıldı');
    } catch (e) {
      toast.error('Hata: ' + e.message);
    }
    setProcessingIds(prev => { const s = new Set(prev); s.delete(record.id); return s; });
    loadData();
  };

  const handleDelete = async (record) => {
    if (!confirm('Bu kaydı silmek istediğinize emin misiniz?')) return;
    await base44.entities.PolicyRecord.delete(record.id);
    toast.success('Kayıt silindi');
    loadData();
  };

  const filteredAndSorted = records
    .filter(r => {
      if (filterBranch !== 'all' && r.branch_id !== filterBranch) return false;
      if (filterCompany !== 'all' && r.company_id !== filterCompany) return false;
      if (filterType !== 'all' && r.policy_type_id !== filterType) return false;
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
  
  if (filterType !== 'all') {
    const pt = policyTypes.find(p => p.id === filterType);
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

  const SortIcon = ({ field }) => {
    if (sortField !== field) return <ChevronUp className="w-3 h-3 opacity-20" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-3 h-3 text-primary" />
      : <ChevronDown className="w-3 h-3 text-primary" />;
  };

  // Calculate total premium from prim field
  const totalPremium = filteredAndSorted.reduce((sum, r) => {
    const prem = r.extracted_data?.prim;
    return sum + (typeof prem === 'number' ? prem : 0);
  }, 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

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
              <p className="text-3xl font-bold text-primary mt-1">
                {new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(totalPremium)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-muted-foreground text-sm">Filtrelenen Kayıtlar</p>
              <p className="text-2xl font-semibold text-foreground mt-1">{filteredAndSorted.length}</p>
            </div>
          </div>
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
                {policyTypes.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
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
                <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Sütunları Yönet</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4 h-[70vh]">
                      {/* Sol Taraf - Tanımlı Sütunlar */}
                      <div className="flex flex-col border border-border rounded-lg overflow-hidden">
                        <div className="bg-muted/50 p-3 border-b border-border">
                          <p className="text-sm font-semibold">Tanımlı Sütunlar</p>
                        </div>
                        <div className="flex-1 overflow-y-auto p-3 space-y-2">
                          <DragDropContext
                            onDragEnd={(result) => {
                              const { source, destination } = result;
                              if (!destination || source.index === destination.index) return;
                              const newColumns = [...visibleColumns];
                              const [movedItem] = newColumns.splice(source.index, 1);
                              newColumns.splice(destination.index, 0, movedItem);
                              setVisibleColumns(newColumns);
                            }}
                          >
                            <Droppable droppableId="defined-columns">
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.droppableProps}
                                  className={`space-y-2 min-h-[200px] ${snapshot.isDraggingOver ? 'bg-primary/5' : ''}`}
                                >
                                  {visibleColumns.map((col, index) => {
                                    const isGroup = typeof col === 'object';
                                    const baseLabels = {
                                      file_name: 'Dosya',
                                      branch_name: 'Şube',
                                      company_name: 'Şirket',
                                      policy_type_name: 'Tür'
                                    };
                                    const label = isGroup ? col.label : (baseLabels[col] || col);
                                    const colId = isGroup ? col.label : col;
                                    return (
                                      <Draggable key={colId} draggableId={colId} index={index}>
                                        {(provided, snapshot) => (
                                          <div
                                            ref={provided.innerRef}
                                            {...provided.draggableProps}
                                            className={`p-2.5 rounded border ${
                                              snapshot.isDragging ? 'bg-primary text-white border-primary shadow-lg' : 'bg-card border-border'
                                            }`}
                                          >
                                            <div {...provided.dragHandleProps} className="flex items-center gap-2">
                                              <GripVertical className={`w-3.5 h-3.5 ${snapshot.isDragging ? 'text-white' : 'text-muted-foreground'}`} />
                                              <div className="flex-1">
                                                <p className={`text-xs font-medium ${snapshot.isDragging ? 'text-white' : ''}`}>{label}</p>
                                                {isGroup && col.subColumns.length > 0 && (
                                                  <p className={`text-xs mt-1 ${snapshot.isDragging ? 'text-white/80' : 'text-muted-foreground'}`}>
                                                    {col.subColumns.join(', ').substring(0, 30)}...
                                                  </p>
                                                )}
                                              </div>
                                            </div>
                                          </div>
                                        )}
                                      </Draggable>
                                    );
                                  })}
                                  {provided.placeholder}
                                </div>
                              )}
                            </Droppable>
                          </DragDropContext>
                        </div>
                      </div>

                      {/* Sağ Taraf - Sistem Sütunları */}
                      <div className="flex flex-col border border-border rounded-lg overflow-hidden">
                        <div className="bg-muted/50 p-3 border-b border-border">
                          <p className="text-sm font-semibold">Sistem Tanımlı Sütunlar</p>
                        </div>
                        <div className="flex-1 overflow-y-auto p-3 space-y-2">
                          <DragDropContext
                            onDragEnd={(result) => {
                              if (!result.destination) return;
                              const systemColName = result.draggableId;
                              const targetGroupLabel = result.destination.droppableId.replace('group-', '');
                              const targetCol = visibleColumns.find(c => typeof c === 'object' && c.label === targetGroupLabel);
                              
                              if (targetCol && !targetCol.subColumns.includes(systemColName)) {
                                const newVisibleColumns = visibleColumns.map(c => 
                                  typeof c === 'object' && c.label === targetGroupLabel 
                                    ? { ...c, subColumns: [...c.subColumns, systemColName] }
                                    : c
                                );
                                setVisibleColumns(newVisibleColumns);
                                
                                const newColumnGroups = { ...columnGroups };
                                if (!newColumnGroups[targetGroupLabel].includes(systemColName)) {
                                  newColumnGroups[targetGroupLabel] = [...newColumnGroups[targetGroupLabel], systemColName];
                                }
                                setColumnGroups(newColumnGroups);
                              }
                            }}
                          >
                            <Droppable droppableId="system-columns" isDropDisabled={true}>
                              {(provided) => (
                                <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
                                  {allDataKeys.map((key) => {
                                    const isAlreadyUsed = visibleColumns.some(col => 
                                      typeof col === 'object' && col.subColumns.includes(key.key)
                                    );
                                    return (
                                      <Draggable key={key.key} draggableId={key.key} index={allDataKeys.indexOf(key)}>
                                        {(provided, snapshot) => (
                                          <div
                                            ref={provided.innerRef}
                                            {...provided.draggableProps}
                                            {...provided.dragHandleProps}
                                            className={`p-2.5 rounded border text-xs cursor-move transition-all ${
                                              snapshot.isDragging 
                                                ? 'bg-primary text-white border-primary shadow-lg' 
                                                : isAlreadyUsed
                                                ? 'bg-muted/30 border-border opacity-60'
                                                : 'bg-card border-border hover:bg-muted/50'
                                            }`}
                                          >
                                            <p className="font-medium">{key.key}</p>
                                            {!isAlreadyUsed && <p className={`text-xs mt-0.5 ${snapshot.isDragging ? 'text-white/70' : 'text-muted-foreground'}`}>Sürükle ve bırak</p>}
                                            {isAlreadyUsed && <p className="text-xs mt-0.5 opacity-70">Zaten kullanılıyor</p>}
                                          </div>
                                        )}
                                      </Draggable>
                                    );
                                  })}
                                  {provided.placeholder}
                                </div>
                              )}
                            </Droppable>
                          </DragDropContext>
                        </div>
                      </div>
                    </div>

                    {/* Ana Sütunlar Tanımı */}
                    <div>
                      <p className="text-sm font-semibold mb-3">Görünen Sütunlar</p>
                      <DragDropContext
                        onDragEnd={(result) => {
                          const { source, destination } = result;
                          if (!destination || source.index === destination.index) return;
                          const newColumns = [...visibleColumns];
                          const [movedItem] = newColumns.splice(source.index, 1);
                          newColumns.splice(destination.index, 0, movedItem);
                          setVisibleColumns(newColumns);
                        }}
                      >
                        <Droppable droppableId="columns">
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.droppableProps}
                              className={`space-y-2 p-3 rounded-lg border ${snapshot.isDraggingOver ? 'bg-primary/5 border-primary/30' : 'border-border/50 bg-muted/10'}`}
                            >
                              {visibleColumns.map((col, index) => {
                                const isGroup = typeof col === 'object';
                                const baseLabels = {
                                  file_name: 'Dosya',
                                  branch_name: 'Şube',
                                  company_name: 'Şirket',
                                  policy_type_name: 'Tür'
                                };
                                const label = isGroup ? col.label : (baseLabels[col] || allDataKeys.find(k => k.key === col)?.label || col);
                                const colId = isGroup ? col.label : col;
                                return (
                                  <Draggable key={colId} draggableId={colId} index={index}>
                                    {(provided, snapshot) => (
                                      <div
                                        ref={provided.innerRef}
                                        {...provided.draggableProps}
                                        className={`flex items-center gap-2 px-3 py-2 rounded transition-colors ${
                                          snapshot.isDragging ? 'bg-primary shadow-md' : 'bg-card border border-border'
                                        }`}
                                      >
                                        <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing">
                                          <GripVertical className={`w-4 h-4 ${snapshot.isDragging ? 'text-white' : 'text-muted-foreground'}`} />
                                        </div>
                                        <div className="flex-1">
                                          <label className={`cursor-pointer text-sm font-medium ${snapshot.isDragging ? 'text-white' : ''}`}>{label}</label>
                                          {isGroup && (
                                            <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap gap-1">
                                              {col.subColumns.map(sc => <span key={sc} className="px-1.5 py-0.5 bg-muted/50 rounded">{sc}</span>)}
                                            </div>
                                          )}
                                        </div>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-5 w-5"
                                          onClick={() => setVisibleColumns(visibleColumns.filter((c, i) => i !== index))}
                                        >
                                          <X className="w-3 h-3" />
                                        </Button>
                                      </div>
                                    )}
                                  </Draggable>
                                );
                              })}
                              {provided.placeholder}
                            </div>
                          )}
                        </Droppable>
                      </DragDropContext>
                    </div>

                    <div>
                      <p className="text-sm font-semibold mb-3">Ana Sütunlar Tanımla</p>
                      <div className="space-y-3 max-h-96 overflow-y-auto" id="column-groups-section">
                        {Object.entries(columnGroups).map(([groupName, subColumns]) => (
                          <DragDropContext
                            key={groupName}
                            onDragEnd={(result) => {
                              if (result.destination?.droppableId === `group-${groupName}`) {
                                const systemColName = result.draggableId;
                                if (!subColumns.includes(systemColName)) {
                                  const updated = [...subColumns, systemColName];
                                  const newGroups = { ...columnGroups, [groupName]: updated };
                                  setColumnGroups(newGroups);
                                  setVisibleColumns(visibleColumns.map(c => 
                                    typeof c === 'object' && c.label === groupName ? { ...c, subColumns: updated } : c
                                  ));
                                }
                              }
                            }}
                          >
                            <div className="p-3 border border-border rounded-lg">
                              <div className="flex items-center justify-between mb-2">
                                <h4 className="font-medium text-sm">{groupName}</h4>
                                <div className="flex gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 text-xs"
                                    onClick={() => {
                                      const newName = prompt('Yeni adı girin:', groupName);
                                      if (newName && newName !== groupName) {
                                        const newGroups = { ...columnGroups };
                                        newGroups[newName] = newGroups[groupName];
                                        delete newGroups[groupName];
                                        setColumnGroups(newGroups);
                                        setVisibleColumns(visibleColumns.map(c => 
                                          typeof c === 'object' && c.label === groupName ? { ...c, label: newName } : c
                                        ));
                                      }
                                    }}
                                  >
                                    Düzenle
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 text-xs text-red-500 hover:text-red-600"
                                    onClick={() => {
                                      if (window.confirm(`"${groupName}" sütununu silmek istediğinize emin misiniz?`)) {
                                        const newGroups = { ...columnGroups };
                                        delete newGroups[groupName];
                                        setColumnGroups(newGroups);
                                        setVisibleColumns(visibleColumns.filter(c => !(typeof c === 'object' && c.label === groupName)));
                                      }
                                    }}
                                  >
                                    Sil
                                  </Button>
                                </div>
                             </div>
                            <Droppable droppableId={`group-${groupName}`} type="SYSTEM_COLUMN">
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.droppableProps}
                                  className={`space-y-1 mb-2 p-2 rounded min-h-[40px] ${snapshot.isDraggingOver ? 'bg-primary/10 border border-primary/30' : 'bg-muted/30'}`}
                                >
                                  {subColumns.map((subCol, idx) => (
                                    <div key={idx} className="flex items-center justify-between px-2 py-1.5 bg-card rounded text-xs border border-border/50">
                                      <span>{subCol}</span>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-4 w-4"
                                        onClick={() => {
                                          const updated = subColumns.filter((_, i) => i !== idx);
                                          if (updated.length === 0) {
                                            const newGroups = { ...columnGroups };
                                            delete newGroups[groupName];
                                            setColumnGroups(newGroups);
                                            setVisibleColumns(visibleColumns.filter(c => !(typeof c === 'object' && c.label === groupName)));
                                          } else {
                                            const newGroups = { ...columnGroups, [groupName]: updated };
                                            setColumnGroups(newGroups);
                                            setVisibleColumns(visibleColumns.map(c => 
                                              typeof c === 'object' && c.label === groupName ? { ...c, subColumns: updated } : c
                                            ));
                                          }
                                        }}
                                      >
                                        <X className="w-3 h-3" />
                                      </Button>
                                    </div>
                                  ))}
                                  {provided.placeholder}
                                </div>
                              )}
                            </Droppable>
                            {editingGroupName === groupName ? (
                              <div className="flex gap-2">
                                <Input
                                  placeholder="Sütun adı..."
                                  value={newSubColumnName}
                                  onChange={(e) => setNewSubColumnName(e.target.value)}
                                  className="text-xs h-7"
                                  onKeyPress={(e) => {
                                    if (e.key === 'Enter' && newSubColumnName.trim()) {
                                      const updated = [...subColumns, newSubColumnName.trim()];
                                      const newGroups = { ...columnGroups, [groupName]: updated };
                                      setColumnGroups(newGroups);
                                      setVisibleColumns(visibleColumns.map(c => 
                                        typeof c === 'object' && c.label === groupName ? { ...c, subColumns: updated } : c
                                      ));
                                      setNewSubColumnName('');
                                      setEditingGroupName(null);
                                    }
                                  }}
                                />
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    if (newSubColumnName.trim()) {
                                      const updated = [...subColumns, newSubColumnName.trim()];
                                      const newGroups = { ...columnGroups, [groupName]: updated };
                                      setColumnGroups(newGroups);
                                      setVisibleColumns(visibleColumns.map(c => 
                                        typeof c === 'object' && c.label === groupName ? { ...c, subColumns: updated } : c
                                      ));
                                      setNewSubColumnName('');
                                      setEditingGroupName(null);
                                    }
                                  }}
                                >
                                  Ekle
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    setEditingGroupName(null);
                                    setNewSubColumnName('');
                                  }}
                                >
                                  İptal
                                </Button>
                              </div>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                className="w-full h-7 text-xs"
                                onClick={() => {
                                  setEditingGroupName(groupName);
                                  setNewSubColumnName('');
                                }}
                              >
                                <Plus className="w-3 h-3 mr-1" />
                                Alt Sütun Ekle
                              </Button>
                            )}
                            </div>
                            </DragDropContext>
                            ))}
                            </div>
                            </div>

                    <div>
                      <p className="text-sm font-semibold mb-2">Yeni Ana Sütun Ekle</p>
                      <div className="flex gap-2">
                        <Input
                          placeholder="Sütun adı..."
                          value={newColumnName}
                          onChange={(e) => setNewColumnName(e.target.value)}
                          className="text-sm h-8"
                        />
                        <Button
                          size="sm"
                          className="h-8"
                          onClick={() => {
                            if (newColumnName.trim()) {
                              setColumnGroups({
                                ...columnGroups,
                                [newColumnName]: []
                              });
                              setVisibleColumns([...visibleColumns, { label: newColumnName, subColumns: [] }]);
                              setNewColumnName('');
                            }
                          }}
                        >
                          <Plus className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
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
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b border-border sticky top-0">
              <tr>
                {visibleColumns.find(c => c === 'file_name') && (
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort('file_name')}>
                    <div className="flex items-center gap-1">Dosya <SortIcon field="file_name" /></div>
                  </th>
                )}
                {visibleColumns.find(c => c === 'branch_name') && (
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort('branch_name')}>
                    <div className="flex items-center gap-1">Şube <SortIcon field="branch_name" /></div>
                  </th>
                )}
                {visibleColumns.find(c => c === 'company_name') && (
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort('company_name')}>
                    <div className="flex items-center gap-1">Şirket <SortIcon field="company_name" /></div>
                  </th>
                )}
                {visibleColumns.find(c => c === 'policy_type_name') && (
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort('policy_type_name')}>
                    <div className="flex items-center gap-1">Tür <SortIcon field="policy_type_name" /></div>
                  </th>
                )}
                {visibleColumns.filter(col => typeof col === 'object').map(col => (
                  <th key={col.label} className="text-left py-3 px-4 font-medium text-muted-foreground text-center" colSpan={col.subColumns.length || 1}>
                    {col.label}
                  </th>
                ))}
                {visibleColumns.filter(col => typeof col === 'string' && !['file_name', 'branch_name', 'company_name', 'policy_type_name'].includes(col)).map(col => {
                   const dataKey = allDataKeys.find(k => k.key === col);
                   const label = dataKey?.label || col;
                   return (
                     <th key={col} className="text-left py-3 px-4 font-medium text-muted-foreground whitespace-nowrap">{label}</th>
                   );
                 })}
                <th className="text-left py-3 px-4 font-medium text-muted-foreground">Durum</th>
                <th className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort('created_date')}>
                  <div className="flex items-center gap-1">Tarih <SortIcon field="created_date" /></div>
                </th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + allDataKeys.length + 2} className="py-16 text-center text-muted-foreground">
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
                       <td className="py-3 px-4">
                         <div className="flex items-center gap-2">
                           <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                           <span className="text-xs text-muted-foreground">{r.file_name || 'Adsız'}</span>
                         </div>
                       </td>
                     )}
                    {visibleColumns.find(c => c === 'branch_name') && (
                      <td className="py-3 px-4">
                        <span className="font-medium">{r.branch_name || '-'}</span>
                      </td>
                    )}
                    {visibleColumns.find(c => c === 'company_name') && (
                      <td className="py-3 px-4 text-muted-foreground">{r.company_name || '-'}</td>
                    )}
                    {visibleColumns.find(c => c === 'policy_type_name') && (
                      <td className="py-3 px-4">
                        <Badge variant="secondary" className="text-xs">{r.policy_type_name || '-'}</Badge>
                      </td>
                    )}
                    {visibleColumns.filter(col => typeof col === 'object').map(group => {
                      const values = group.subColumns.map(subCol => r.extracted_data?.[subCol]).filter(v => v != null);
                      const displayValue = values.length > 0 ? values.join(' / ') : "—";
                      return (
                        <td key={group.label} className="py-3 px-4 text-sm">
                          <span className={values.length === 0 ? "text-muted-foreground/40" : ""}>
                            {displayValue.substring(0, 50)}
                          </span>
                        </td>
                      );
                    })}
                    {visibleColumns.filter(col => typeof col === 'string' && !['file_name', 'branch_name', 'company_name', 'policy_type_name'].includes(col)).map(col => {
                      const value = r.extracted_data?.[col];
                      const field = allDataKeys.find(k => k.key === col);
                      let displayValue = "—";
                      
                      if (value != null) {
                        if (field?.type === 'currency') {
                          displayValue = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(value);
                        } else if (field?.type === 'date') {
                          try {
                            displayValue = new Date(value).toLocaleDateString('tr-TR');
                          } catch {
                            displayValue = String(value).substring(0, 30);
                          }
                        } else {
                          displayValue = String(value).substring(0, 30);
                        }
                      }
                      
                      return (
                        <td key={col} className="py-3 px-4 text-sm whitespace-nowrap">
                          <span className={value == null ? "text-muted-foreground/40" : ""}>
                            {displayValue}
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-3 px-4">
                      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${status.bg} ${status.color}`}>
                        <StatusIcon className={`w-3 h-3 ${status.spin ? 'animate-spin' : ''}`} />
                        {status.label}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground text-xs whitespace-nowrap">
                      {r.created_date ? new Date(r.created_date).toLocaleDateString('tr-TR') : '-'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1">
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