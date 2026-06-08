import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Upload, Search, RefreshCw, FileText, CheckCircle, Clock, AlertCircle, Loader2, Eye, Trash2, ChevronUp, ChevronDown, Settings, X, Plus, StopCircle, Star, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Zap, RotateCcw, Copy } from 'lucide-react';
import CompanyLogo from '@/components/CompanyLogo';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { useToast } from '@/components/ui/use-toast';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import UploadModal from '@/components/UploadModal';
import UploadPanel from '@/components/UploadPanel';
import { findSuspiciousZeyilRecords } from '@/lib/policyZeyilAudit';
import PullToRefresh from '@/components/mobile/PullToRefresh';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { getPrimTRY, getRecordDateObj } from '@/lib/utils';
import { usePolicyRecordsSync } from '@/hooks/usePolicyRecordsSync';
import { getTotalsBranchScopeId } from '@/lib/permissions';
import MobilePolicyCard from '@/components/policies/MobilePolicyCard';
import DuplicateCleanupModal from '@/components/policies/DuplicateCleanupModal';
import DuplicateRecordsPanel from '@/components/policies/DuplicateRecordsPanel';
import PaginationBar from '@/components/policies/PaginationBar';
import PolicyDualRow from '@/components/policies/PolicyDualRow';
import PendingDuplicatesPanel from '@/components/policies/PendingDuplicatesPanel';

import { DEFAULT_COLUMN_GROUPS, DEFAULT_VISIBLE_COLUMNS } from '@/lib/policiesConfig';

const STATUS_CONFIG = {
  completed: { label: 'Ok', icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-100' },
  processing: { label: 'İşleniyor', icon: Loader2, color: 'text-blue-600', bg: 'bg-blue-100', spin: true },
  pending: { label: 'Bekliyor', icon: Clock, color: 'text-amber-500', bg: 'bg-amber-100' },
  pending_type: { label: 'Tür Bek', icon: Clock, color: 'text-purple-500', bg: 'bg-purple-100' },
  failed: { label: 'Hatalı', icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-100' },
  duplicate: { label: 'Mükerrer', icon: AlertCircle, color: 'text-slate-500', bg: 'bg-slate-200' },
};

export default function Policies() {
  const { toast: toastUi } = useToast();
  const navigate = useNavigate();

  const formatWholeNumber = (value) => {
    return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(value);
  };
  const queryClient = useQueryClient();
  const isRetryingRef = useRef(false);
  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list(null, 1000) });
  const { data: allUsers = [] } = useQuery({ queryKey: ['allUsers'], queryFn: () => base44.entities.User.list(null, 1000) });
  const userNameByEmail = (() => {
    const map = {};
    allUsers.forEach(u => { if (u.email) map[u.email.toLowerCase()] = u.full_name || u.email; });
    return map;
  })();
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list(null, 1000) });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list(null, 1000) });
  const { data: records = [], isLoading: recordsLoading } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });
  const [user, setUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const totalsBranchScopeId = getTotalsBranchScopeId(user);
  // Kullanıcı yüklenene kadar yükleme durumunda kal — yoksa kısa süre tüm şubelerin verileri görünür
  const loading = (recordsLoading && records.length === 0) || !userLoaded;

  // Cache'i güncellemek için yardımcı (optimistic update'ler için)
  const updateRecordsCache = (updater) => {
    queryClient.setQueryData(['policyRecords'], (prev) => Array.isArray(prev) ? updater(prev) : prev);
  };

  // Gerçek zamanlı kayıt senkronizasyonu uygulama genelinde (Layout) yapılır,
  // ancak retry sırasında cache'in canlı olaylarla ezilmesini engelle.
  usePolicyRecordsSync(() => isRetryingRef.current);
  const getInitialFilters = () => {
    const params = new URLSearchParams(window.location.search);
    const hasUrlParams = params.toString().length > 0;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('policiesFilters') || '{}'); } catch {}
    const get = (key, def) => hasUrlParams ? (params.get(key) || def) : (saved[key] || def);
    return {
      search: get('search', ''),
      branch: get('branch', 'all'),
      company: get('company', 'all'),
      type: get('type', 'all'),
      status: get('status', 'all'),
      year: get('year', 'all'),
      month: get('month', 'all'),
      documentType: get('documentType', 'all'),
      zeyil: get('zeyil', 'all'),
      audit: get('audit', 'all'),
      startDate: get('startDate', ''),
      endDate: get('endDate', ''),
      folder: get('folder', 'all'),
      zeyilNo: get('zeyilNo', 'all'),
      description: get('description', 'all'),
      dateField: get('dateField', 'created'),
      datePreset: get('datePreset', 'all'),
    };
  };
  const initialFilters = getInitialFilters();

  const [search, setSearch] = useState(initialFilters.search);
  const [filterBranch, setFilterBranch] = useState(initialFilters.branch);
  const [filterCompany, setFilterCompany] = useState(initialFilters.company);
  const [filterType, setFilterType] = useState(initialFilters.type);
  const [filterStatus, setFilterStatus] = useState(initialFilters.status);
  const [filterYear, setFilterYear] = useState(initialFilters.year);
  const [filterMonth, setFilterMonth] = useState(initialFilters.month);
  const [filterDocumentType, setFilterDocumentType] = useState(initialFilters.documentType);
  const [filterZeyil, setFilterZeyil] = useState(initialFilters.zeyil);
  const [filterAudit, setFilterAudit] = useState(initialFilters.audit);
  const [sortField, setSortField] = useState('created_date');
  const [sortDir, setSortDir] = useState('desc');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showUpload, setShowUpload] = useState(false);
  const [processingIds, setProcessingIds] = useState(new Set());
  const [bulkRetrying, setBulkRetrying] = useState(false);
  const [bulkFilling, setBulkFilling] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [columnGroups, setColumnGroups] = useState(DEFAULT_COLUMN_GROUPS);
  const [typeGroups, setTypeGroups] = useState({});
  const [visibleColumns, setVisibleColumns] = useState(DEFAULT_VISIBLE_COLUMNS);
  const [globalMainTypes, setGlobalMainTypes] = useState([]);
  const [zeyilTypeGroups, setZeyilTypeGroups] = useState({});
  const [showTraining, setShowTraining] = useState(null);
  const [recordToDelete, setRecordToDelete] = useState(null);
  const [pageSize, setPageSize] = useState(() => {
    const saved = Number(localStorage.getItem('policiesPageSize'));
    return [10, 25, 50, 100, 200, 500, 1000].includes(saved) ? saved : 10;
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [cleanupDupLoading, setCleanupDupLoading] = useState(false);
  const [duplicateResult, setDuplicateResult] = useState(null);
  const [backfillLoading, setBackfillLoading] = useState(false);
  const [filterStartDate, setFilterStartDate] = useState(initialFilters.startDate);
  const [filterEndDate, setFilterEndDate] = useState(initialFilters.endDate);
  const [filterFolder, setFilterFolder] = useState(initialFilters.folder || 'all');
  const [filterZeyilNo, setFilterZeyilNo] = useState(initialFilters.zeyilNo || 'all');
  const [filterDescription, setFilterDescription] = useState(initialFilters.description || 'all');
  const [filterDatePreset, setFilterDatePreset] = useState(() => {
    if (initialFilters.datePreset && initialFilters.datePreset !== 'all') return initialFilters.datePreset;
    if (!initialFilters.startDate) return 'all';
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    if (initialFilters.startDate === todayStr && initialFilters.endDate === todayStr) return 'today';
    return 'custom';
  });
  const [filterDateField, setFilterDateField] = useState(initialFilters.dateField || 'created');
  const retryLocksRef = useRef(new Set());
  const bulkRetryLockRef = useRef(false);

  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  const shouldRetryLoad = (error) => {
    const message = String(error?.message || '').toLowerCase();
    return error?.status === 429 || error?.status === 502 || message.includes('rate limit') || message.includes('502');
  };

  // Kayıtları arka planda tazele: cache'i invalidate eder, useQuery yeniden çeker
  const loadData = async () => {
    await queryClient.invalidateQueries({ queryKey: ['policyRecords'] });
  };

  // Kullanıcıyı bir kez yükle (şube filtresi + non-admin kısıtı için)
  useEffect(() => {
    let cancelled = false;
    base44.auth.me().then(u => {
      if (cancelled) return;
      if (u) {
        setUser(u);
        if (u.role !== 'admin') {
          // Admin olmayan kullanıcılarda sayfa her zaman sıfırlanmış filtrelerle açılır
          // (URL paramı yoksa kaydedilmiş filtreleri yok say)
          const hasUrlParams = new URLSearchParams(window.location.search).toString().length > 0;
          if (!hasUrlParams) {
            setSearch('');
            setFilterBranch('all');
            setFilterCompany('all');
            setFilterType('all');
            setFilterStatus('all');
            setFilterYear('all');
            setFilterMonth('all');
            setFilterDocumentType('all');
            setFilterZeyil('all');
            setFilterAudit('all');
            setFilterStartDate('');
            setFilterEndDate('');
            setFilterFolder('all');
            setFilterZeyilNo('all');
            setFilterDescription('all');
            setFilterDateField('created');
            setFilterDatePreset('all');
          }

          const userBranch = u.branch_name || u.data?.branch_name || '';
          const userBranchId = u.branch_id || u.data?.branch_id;
          const extraIds = u.extra_branch_ids || u.data?.extra_branch_ids || [];
          // MERKEZ veya ek şubesi olanlar: birden fazla şubeyi görebildiği için filtreyi "all" bırak.
          // Sadece tek şubeli kullanıcılarda filtreyi kendi şubesine sabitle.
          if (userBranch !== 'MERKEZ' && extraIds.length === 0 && userBranchId && !hasUrlParams) {
            setFilterBranch(userBranchId);
          }
        }
      }
      setUserLoaded(true);
    }).catch(() => { setUserLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const fetchMainTypes = async () => {
      try {
        const u = await base44.auth.me();
        if (!u) return;
        const settings = await base44.entities.UserSettings.filter({ user_email: u.email, page: 'companies' });
        if (settings && settings.length > 0) {
          if (settings[0].type_groups) {
            const groups = JSON.parse(settings[0].type_groups);
            setGlobalMainTypes(Object.keys(groups).sort((a, b) => a.localeCompare(b, 'tr')));
          }
          if (settings[0].zeyil_type_groups) {
            const parsedZeyilGroups = JSON.parse(settings[0].zeyil_type_groups);
            setZeyilTypeGroups(parsedZeyilGroups || {});
          }
        }
      } catch (e) {}
    };
    fetchMainTypes();
  }, []);

  // Auto-refresh when tab becomes visible again (reconnect safety)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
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
      return;
    }

    retryLocksRef.current.add(record.id);
    isRetryingRef.current = true;
    setProcessingIds(prev => new Set([...prev, record.id]));

    try {
      updateRecordsCache(prev => prev.map(r => r.id === record.id ? { ...r, extraction_status: 'processing', extraction_error: null } : r));
      await base44.entities.PolicyRecord.update(record.id, { extraction_status: 'processing' });
      
      const res = await base44.functions.invoke('extractPdfData', { 
        record_id: record.id, 
        file_url: record.file_url,
        force_extract: true,
        force_reextract_all: true
      });
      
      if (res.data?.success || res.data?.skipped) {
        // Verify that data was actually extracted
        const refreshed = await base44.entities.PolicyRecord.filter({ id: record.id }, null, 1);
        const extractedData = refreshed?.[0]?.extracted_data || {};
        const extractedKeys = Object.keys(extractedData).filter(k => !k.startsWith('_'));
        const hasRealData = extractedKeys.some(k => {
          const v = extractedData[k];
          return v != null && v !== '' && v !== 'NULL' && k !== 'description';
        });
        if (hasRealData) {
          toast.success('Yapay zeka analizi tamamlandı');
        } else {
          toast.warning('Analiz tamamlandı ancak veriler çıkarılamadı. Şablonu veya yapay zeka notunu kontrol edin.');
        }
      } else {
        throw new Error(res.data?.error || 'Bilinmeyen bir hata oluştu');
      }
    } catch (e) {
      toast.error('Hata: ' + e.message);
      await base44.entities.PolicyRecord.update(record.id, { extraction_status: 'failed', extraction_error: e.message });
    } finally {
      await loadData();
      isRetryingRef.current = false;
      retryLocksRef.current.delete(record.id);
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(record.id);
        return next;
      });
    }
  };

  // Check if a record has missing data based on its PolicyType's extraction_fields
  // Falls back to visible column groups if no PolicyType match found
  const hasEmptyColumns = (record) => {
    if (!record.extracted_data) return true;
    const data = record.extracted_data;
    
    // Find the record's PolicyType and check its extraction_fields
    const pt = record.policy_type_id ? policyTypes.find(p => p.id === record.policy_type_id) : null;
    if (pt && Array.isArray(pt.extraction_fields) && pt.extraction_fields.length > 0) {
      for (const field of pt.extraction_fields) {
        const val = data[field.key];
        if (val == null || val === '' || val === 'NULL') return true;
      }
      return false;
    }

    // Fallback: check visible column groups
    const objectCols = visibleColumns.filter(col => typeof col === 'object');
    for (const group of objectCols) {
      if (!group.subColumns || group.subColumns.length === 0) continue;
      const values = group.subColumns
        .map(sc => data[sc])
        .filter(v => v != null && v !== '' && v !== 'NULL');
      if (values.length === 0) return true;
    }
    return false;
  };

  const getRetryableRecords = () => {
    return filteredAndSorted.filter(record => {
      if (processingIds.has(record.id)) return false;
      // Failed or processing → always retryable
      if (['failed', 'processing'].includes(record.extraction_status)) return true;
      // Completed but has empty columns → retryable
      if (record.extraction_status === 'completed' && hasEmptyColumns(record)) return true;
      return false;
    });
  };

  const handleBulkFillIncomplete = async () => {
    const incompleteRecords = records.filter(r => {
      if (processingIds.has(r.id)) return false;
      // Sadece pending (hiç işlenmemiş) kayıtları al
      // completed olanları dokunma — onlar zaten çıkarılmış
      return r.extraction_status === 'pending';
    });
    if (incompleteRecords.length === 0) {
      toast.info('Eksik alan içeren tamamlanmış kayıt yok');
      return;
    }
    setBulkFilling(true);
    const ids = incompleteRecords.map(r => r.id);
    setProcessingIds(prev => new Set([...prev, ...ids]));
    try {
      await base44.functions.invoke('queuePolicyReruns', { record_ids: ids, force_requeue_pending: true });
      const pendingCount = incompleteRecords.filter(r => r.extraction_status === 'pending').length;
      const incompleteDoneCount = incompleteRecords.length - pendingCount;
      toast.success(`${incompleteRecords.length} kayıt kuyruğa alındı (${pendingCount} bekleyen + ${incompleteDoneCount} eksik)`);
      await wait(1500);
      await loadData();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setBulkFilling(false);
      setProcessingIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
    }
  };

  const handleStopAll = async () => {
    if (!window.confirm('İşleniyor ve bekleyen tüm kayıtlar durdurulacak. Emin misiniz?')) return;
    setStopping(true);
    try {
      const res = await base44.functions.invoke('stopExtractions', {});
      toast.success(res.data.message || 'Durduruldu');
      await loadData();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setStopping(false);
    }
  };

  const handleBulkRetry = async () => {
    if (bulkRetryLockRef.current) {
      return;
    }

    const retryableRecords = getRetryableRecords();

    if (retryableRecords.length === 0) {
      toast.error('Yeniden çalıştırılacak uygun kayıt yok');
      return;
    }

    const retryableIds = retryableRecords.map(record => record.id);
    bulkRetryLockRef.current = true;
    setBulkRetrying(true);
    setProcessingIds(prev => new Set([...prev, ...retryableIds]));
    updateRecordsCache(prev => prev.map(record =>
      retryableIds.includes(record.id)
        ? { ...record, extraction_status: 'pending', extraction_error: null }
        : record
    ));

    try {
      await base44.functions.invoke('queuePolicyReruns', {
        record_ids: retryableIds
      });
      toast.success(`${retryableRecords.length} kayıt arka planda yeniden başlatıldı`);
      await wait(1500);
      await loadData();
    } catch (e) {
      toast.error('Hata: ' + e.message);
      await loadData();
    } finally {
      bulkRetryLockRef.current = false;
      setBulkRetrying(false);
      setProcessingIds(prev => {
        const next = new Set(prev);
        retryableIds.forEach(id => next.delete(id));
        return next;
      });
    }
  };

  const handleDeleteConfirm = async () => {
    try {
      const fileInfo = {
        file_name: recordToDelete.file_name,
        folder_path: recordToDelete.folder_path,
        branch_id: recordToDelete.branch_id,
        branch_name: recordToDelete.branch_name
      };
      await base44.entities.PolicyRecord.delete(recordToDelete.id);
      
      try {
        await base44.entities.FileChangeLog.create({
          event_type: 'deleted',
          file_name: fileInfo.file_name || 'İsimsiz Kayıt',
          folder_path: fileInfo.folder_path || 'Manuel Silme',
          branch_id: fileInfo.branch_id,
          branch_name: fileInfo.branch_name,
          watcher_id: 'manuel'
        });
      } catch(e) {}

      toast.success('Kayıt silindi');
      setRecordToDelete(null);
      loadData();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    }
  };

  const [backfillProgress, setBackfillProgress] = useState(null);

  const handleBackfillFolders = async (mode = 'reset') => {
    setBackfillLoading(true);
    setBackfillProgress(null);
    try {
      let res = await base44.functions.invoke('backfillFolderPaths', { batch_size: 50, mode });
      let data = res.data;
      let totalUpdated = data.updated_in_this_batch || 0;
      const totalNeeds = data.total_needs_update || 0;
      
      setBackfillProgress({ total: totalNeeds, processed: data.processed_in_this_batch || 0, updated: totalUpdated });

      while (!data.done && data._pending_ids?.length > 0) {
        res = await base44.functions.invoke('backfillFolderPaths', {
          batch_size: 50,
          mode,
          _pending_ids: data._pending_ids,
          _total: data._total || totalNeeds
        });
        data = res.data;
        totalUpdated += data.updated_in_this_batch || 0;
        setBackfillProgress(prev => ({
          total: prev?.total || totalNeeds,
          processed: (prev?.total || totalNeeds) - (data.remaining || 0),
          updated: totalUpdated
        }));
      }

      toast.success(`Tamamlandı! Toplam ${totalUpdated} kayıt ${mode === 'reset' ? 'sıfırlandı' : 'güncellendi'}.`);
      setBackfillProgress(null);
      loadData();
    } catch (e) {
      toast.error('Hata: ' + (e?.message || 'Bilinmeyen hata'));
      setBackfillProgress(null);
    } finally {
      setBackfillLoading(false);
    }
  };

  const handleCleanupDuplicates = async () => {
    setCleanupDupLoading(true);
    try {
      const res = await base44.functions.invoke('cleanupDuplicateRecords', {});
      toast.success(`${res.data.deleted_count} duplicate kayıt silindi (${res.data.duplicate_groups} grup)`);
      loadData();
    } catch (e) {
      toast.error('Temizleme hatası: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setCleanupDupLoading(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    if (!window.confirm(`${count} kayıt silinecek. Emin misiniz?`)) return;

    setDeletingSelected(true);
    let deletedCount = 0;
    try {
      for (const id of selectedIds) {
        try {
          const record = records.find(r => r.id === id);
          await base44.entities.PolicyRecord.delete(id);
          
          if (record) {
            try {
              await base44.entities.FileChangeLog.create({
                event_type: 'deleted',
                file_name: record.file_name || 'İsimsiz Kayıt',
                folder_path: record.folder_path || 'Manuel Toplu Silme',
                branch_id: record.branch_id,
                branch_name: record.branch_name,
                watcher_id: 'manuel_toplu'
              });
            } catch(e) {}
          }
          
          deletedCount++;
          await wait(150);
        } catch (e) {
          console.error(`Silinemedi: ${id}`, e.message);
        }
      }
      toast.success(`${deletedCount}/${count} kayıt silindi`);
      setSelectedIds(new Set());
      loadData();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setDeletingSelected(false);
    }
  };

  const availableZeyilNos = (() => {
    const nos = new Set();
    records.forEach(r => {
      const val = r.extracted_data?.zeyil_no;
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        nos.add(String(val).trim());
      }
    });
    return Array.from(nos).sort((a, b) => {
      const na = parseFloat(a), nb = parseFloat(b);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b, 'tr');
    });
  })();

  const availableFolders = (() => {
    const folders = new Set();
    records.forEach(r => {
      if (r.folder_path) {
        const name = r.folder_path.split(/[/\\]/).filter(Boolean).pop();
        if (name) folders.add(name);
      }
    });
    return Array.from(folders).sort((a, b) => a.localeCompare(b, 'tr'));
  })();

  const suspiciousZeyilRecords = findSuspiciousZeyilRecords(records);
  const suspiciousZeyilIds = new Set(suspiciousZeyilRecords.map(record => record.id));

  const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  const applyDateRange = (start, end) => {
    setFilterStartDate(start);
    setFilterEndDate(end);
  };

  const getTodayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

  const getDateRange = (type) => {
    const todayStr = getTodayStr();
    const [y, m, d] = todayStr.split('-').map(Number);
    
    switch(type) {
      case 'today': {
        return [todayStr, todayStr];
      }
      case 'week': {
        const start = new Date(y, m - 1, d - 7);
        const startStr = `${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,'0')}-${String(start.getDate()).padStart(2,'0')}`;
        return [startStr, todayStr];
      }
      case 'month': {
        return [`${y}-${String(m).padStart(2,'0')}-01`, todayStr];
      }
      case 'lastMonth': {
        const prevStart = new Date(y, m - 2, 1);
        const prevEnd = new Date(y, m - 1, 0);
        const startStr = `${prevStart.getFullYear()}-${String(prevStart.getMonth()+1).padStart(2,'0')}-${String(prevStart.getDate()).padStart(2,'0')}`;
        const endStr = `${prevEnd.getFullYear()}-${String(prevEnd.getMonth()+1).padStart(2,'0')}-${String(prevEnd.getDate()).padStart(2,'0')}`;
        return [startStr, endStr];
      }
      case 'all': {
        return ['', ''];
      }
      default:
        return ['', ''];
    }
  };

  const getRecordDate = getRecordDateObj;

  const availableYears = (() => {
    const years = new Set();
    records.forEach(r => {
      const d = getRecordDate(r);
      if (d) years.add(d.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  })();



  const getSortValue = (record, field) => {
    if (field === 'extracted_prim' || field === 'prim') {
      const primVal = getPrimTRY(record);
      return typeof primVal === 'number' ? primVal : 0;
    }
    if (field === 'folder_path') {
      return record.folder_path ? record.folder_path.split(/[/\\]/).filter(Boolean).pop()?.toLowerCase() || '' : '';
    }
    if (field.startsWith('extracted_')) {
      const extractKey = field.replace('extracted_', '');
      const val = record.extracted_data?.[extractKey];
      // Handle numeric strings for proper sorting
      if (val !== null && val !== undefined && val !== '') {
        const num = parseFloat(String(val).replace(/,/g, '.'));
        if (!isNaN(num)) return num;
        return String(val).toLowerCase();
      }
      // Return a value that sorts consistently with numbers (nulls go to end)
      return null;
    }
    return record[field] || '';
  };

  // Build a set of matching policy_type_ids AND policy_type_names for the type filter
  const matchingTypeFilter = (() => {
    if (filterType === 'all') return null;
    if (filterType === '__empty__') return { ids: new Set(), names: new Set(), isEmpty: true };
    if (filterType.startsWith('group:')) {
      const groupName = filterType.slice(6);
      const groupTypeNames = typeGroups[groupName] || [];
      let matchedPts;
      if (groupTypeNames.length > 0) {
        matchedPts = policyTypes.filter(pt => groupTypeNames.includes(pt.name));
      } else {
        // globalMainTypes: eşleşen id'ler + doğrudan policy_type_name eşleşmesi
        matchedPts = policyTypes.filter(pt => pt.name === groupName);
      }
      const ids = new Set(matchedPts.map(pt => pt.id));
      // Ayrıca policy_type_name ile de eşleştir (kayıt silinen/değişen türler için)
      const names = new Set([groupName, ...matchedPts.map(pt => pt.name)]);
      return { ids, names, isEmpty: false };
    }
    if (filterType.startsWith('name:')) {
      const typeName = filterType.slice(5);
      const ids = new Set(policyTypes.filter(pt => pt.name === typeName).map(pt => pt.id));
      const names = new Set([typeName]);
      return { ids, names, isEmpty: false };
    }
    return { ids: new Set([filterType]), names: new Set(), isEmpty: false };
  })();

  // Non-admin/non-MERKEZ kullanıcılar yalnızca izinli şubelerini (kendi + ek şubeler) görebilir
  const allowedBranchIds = (() => {
    const isAdminOrMerkez = user?.role === 'admin' || (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';
    if (isAdminOrMerkez) return null; // null = sınır yok
    const userBranchId = user?.branch_id || user?.data?.branch_id;
    const extraIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
    return new Set([userBranchId, ...extraIds].filter(Boolean));
  })();

  const recordsWithoutStatusFilter = records.filter(r => {
      // İzin sınırı: yetkili olmayan kullanıcılar yalnızca izinli şubelerini görür
      if (allowedBranchIds && !allowedBranchIds.has(r.branch_id)) return false;
      // Arama filtresi
      if (search.trim()) {
        const q = search.trim().toLocaleLowerCase('tr-TR');
        const ed = r.extracted_data || {};
        const searchFields = [
          r.file_name, r.branch_name, r.company_name, r.policy_type_name,
          r.folder_path ? r.folder_path.split(/[/\\]/).filter(Boolean).pop() : '',
          r.document_type, r.zeyil_type,
          ed.adi_soyadi, ed.sigortali_adi, ed.ad_soyad,
          ed.police_no, ed.policeno, ed.yenileme_no,
          ed.plaka, ed.arac_plaka,
          ed.description
        ];
        const match = searchFields.some(f => f && String(f).toLocaleLowerCase('tr-TR').includes(q));
        if (!match) return false;
      }
      if (filterBranch === '__empty__' && r.branch_id) return false;
      if (filterBranch !== 'all' && filterBranch !== '__empty__' && r.branch_id !== filterBranch) return false;
      if (filterCompany === '__empty__' && r.company_id) return false;
      if (filterCompany !== 'all' && filterCompany !== '__empty__' && r.company_id !== filterCompany) return false;
      if (filterFolder !== 'all') {
        const folderName = r.folder_path ? r.folder_path.split(/[/\\]/).filter(Boolean).pop() : '';
        if (filterFolder === '__empty__') {
          if (folderName) return false;
        } else if (folderName !== filterFolder) return false;
      }
      if (matchingTypeFilter) {
        if (matchingTypeFilter.isEmpty) {
          if (r.policy_type_id) return false;
        } else {
          // id ile eşleş VEYA policy_type_name ile eşleş
          const nameMatch = r.policy_type_name && matchingTypeFilter.names.has(r.policy_type_name);
          const idMatch = matchingTypeFilter.ids.has(r.policy_type_id);
          if (!idMatch && !nameMatch) return false;
        }
      }
      if (filterDocumentType !== 'all') {
        const documentTypeVal = String(r.document_type || '').trim();
        if (filterDocumentType === '__empty__') {
          if (documentTypeVal !== '') return false;
        } else if (documentTypeVal !== filterDocumentType) {
          return false;
        }
      }
      if (filterZeyil !== 'all') {
        const zeyilCat = String(r.zeyil_type || '').trim();
        if (filterZeyil === '__undefined__') {
          if (String(r.document_type || '').trim() !== 'Zeyil') return false;
          if (['plus','minus','zero'].includes(zeyilCat)) return false;
        } else if (filterZeyil === '__empty__') {
          if (zeyilCat !== '') return false;
        } else if (['plus', 'minus', 'zero'].includes(filterZeyil)) {
          if (zeyilCat !== filterZeyil) return false;
        }
      }
      if (filterZeyilNo !== 'all') {
        const zeyilNoVal = String(r.extracted_data?.zeyil_no ?? '').trim();
        if (filterZeyilNo === '__empty__') {
          if (zeyilNoVal !== '') return false;
        } else if (zeyilNoVal !== filterZeyilNo) return false;
      }
      if (filterDescription !== 'all') {
        const descVal = String(r.extracted_data?.description ?? '').trim();
        if (filterDescription === '__empty__' && descVal !== '') return false;
        if (filterDescription === '__filled__' && descVal === '') return false;
      }
      if (filterAudit === 'suspicious_zeyil' && !suspiciousZeyilIds.has(r.id)) return false;
      // Yıl/Ay filtreleri HER ZAMAN tanzim tarihine göre çalışır
      if (filterYear !== 'all' || filterMonth !== 'all') {
        const data = r.extracted_data || {};
        const tanzimStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
        if (!tanzimStr) return false;
        const tanzimMatch = String(tanzimStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!tanzimMatch) return false;
        const tYear = parseInt(tanzimMatch[1]);
        const tMonth = parseInt(tanzimMatch[2]) - 1;
        if (filterYear !== 'all' && tYear !== Number(filterYear)) return false;
        if (filterMonth !== 'all' && tMonth !== Number(filterMonth)) return false;
      }
      // Tarih aralığı filtresi dateField'e göre çalışır
      if (filterStartDate || filterEndDate) {
        let d = null;
        if (filterDateField === 'tanzim') {
          const data = r.extracted_data || {};
          const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
          if (dateStr) { const parsed = new Date(dateStr); if (!isNaN(parsed.getTime())) d = parsed; }
        } else {
          d = r.created_date ? new Date(r.created_date) : null;
        }
        if (!d) return false;
        const localDateStr = filterDateField === 'tanzim'
          ? d.toISOString().split('T')[0]
          : d.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
        if (filterStartDate && localDateStr < filterStartDate) return false;
        if (filterEndDate && localDateStr > filterEndDate) return false;
      }
      return true;
  });

  const allFilteredAndSorted = recordsWithoutStatusFilter
    .filter(r => {
      if (filterStatus === 'all' && r.extraction_status === 'duplicate') return false;
      if (filterStatus === 'incomplete' && r.extraction_status === 'completed') return false;
      if (filterStatus === 'incomplete' && r.extraction_status === 'duplicate') return false;
      if (filterStatus === 'retryable') {
        if (processingIds.has(r.id)) return false;
        if (['failed', 'processing'].includes(r.extraction_status)) { /* keep */ }
        else if (r.extraction_status === 'completed' && hasEmptyColumns(r)) { /* keep */ }
        else return false;
      }
      if (filterStatus !== 'all' && filterStatus !== 'incomplete' && filterStatus !== 'retryable' && r.extraction_status !== filterStatus) return false;
      return true;
    })
    .sort((a, b) => {
      let av = getSortValue(a, sortField);
      let bv = getSortValue(b, sortField);
      
      // Null/empty values always go to the end regardless of sort direction
      const aNull = av === null || av === undefined || av === '';
      const bNull = bv === null || bv === undefined || bv === '';
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      
      // Handle numeric sorting
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      
      // Mixed: number vs string — treat both as strings
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      av = String(av);
      bv = String(bv);
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

  const totalPages = Math.max(1, Math.ceil(allFilteredAndSorted.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const filteredAndSorted = allFilteredAndSorted.slice(startIndex, endIndex);

  // Şube + tanzim ayı bazlı sıra numarası: her şube/ay içinde ilk eklenen (en eski) = 1
  const branchRowNumberMap = (() => {
    const map = {};
    const counters = {};
    const getTanzimMonthKey = (rec) => {
      const data = rec.extracted_data || {};
      const tanzimStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
      const m = String(tanzimStr).match(/^(\d{4})-(\d{2})/);
      return m ? `${m[1]}-${m[2]}` : '__notanzim__';
    };
    // Liste created_date azalan; en eski'yi 1 yapmak için sondan başa say
    for (let i = allFilteredAndSorted.length - 1; i >= 0; i--) {
      const rec = allFilteredAndSorted[i];
      const key = `${rec.branch_id || '__none__'}|${getTanzimMonthKey(rec)}`;
      counters[key] = (counters[key] || 0) + 1;
      map[rec.id] = counters[key];
    }
    return map;
  })();

  // Filtreler değiştiğinde URL ve localStorage güncelle
  useEffect(() => {
    const filterState = {
      search, branch: filterBranch, company: filterCompany, type: filterType,
      status: filterStatus, year: filterYear, month: filterMonth,
      documentType: filterDocumentType, zeyil: filterZeyil, audit: filterAudit,
      startDate: filterStartDate, endDate: filterEndDate, folder: filterFolder,
      zeyilNo: filterZeyilNo, dateField: filterDateField, datePreset: filterDatePreset,
      description: filterDescription,
    };
    try { localStorage.setItem('policiesFilters', JSON.stringify(filterState)); } catch {}

    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (filterBranch !== 'all') params.set('branch', filterBranch);
    if (filterCompany !== 'all') params.set('company', filterCompany);
    if (filterType !== 'all') params.set('type', filterType);
    if (filterStatus !== 'all') params.set('status', filterStatus);
    if (filterYear !== 'all') params.set('year', filterYear);
    if (filterMonth !== 'all') params.set('month', filterMonth);
    if (filterDocumentType !== 'all') params.set('documentType', filterDocumentType);
    if (filterZeyil !== 'all') params.set('zeyil', filterZeyil);
    if (filterAudit !== 'all') params.set('audit', filterAudit);
    if (filterStartDate) params.set('startDate', filterStartDate);
    if (filterEndDate) params.set('endDate', filterEndDate);
    if (filterFolder !== 'all') params.set('folder', filterFolder);
    if (filterZeyilNo !== 'all') params.set('zeyilNo', filterZeyilNo);
    if (filterDescription !== 'all') params.set('description', filterDescription);
    if (filterDateField !== 'created') params.set('dateField', filterDateField);
    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', newUrl);
  }, [search, filterBranch, filterCompany, filterType, filterStatus, filterYear, filterMonth, filterDocumentType, filterZeyil, filterAudit, filterStartDate, filterEndDate, filterFolder, filterZeyilNo, filterDateField, filterDatePreset, filterDescription]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterBranch, filterCompany, filterType, filterStatus, filterYear, filterMonth, filterDocumentType, filterZeyil, filterAudit, sortField, sortDir, pageSize, filterStartDate, filterEndDate, filterFolder, filterZeyilNo, filterDateField, filterDescription]);

  // Sayfa değişince seçimleri temizle
  useEffect(() => {
    setSelectedIds(new Set());
  }, [currentPage]);

  // Collect all unique keys from extracted_data with type info
   const allDataKeys = [];
   const fieldMap = {};
   const policeNoVariants = ['police_no', 'yenileme_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];

   // Always include police_zeyil_adi in available fields
   fieldMap['document_type'] = { key: 'document_type', label: 'Poliçe', type: 'text' };
   fieldMap['zeyil_type'] = { key: 'zeyil_type', label: 'Zeyil', type: 'text' };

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
     let groupTypes = policyTypes.filter(pt => groupTypeNames.includes(pt.name));
     // If no types found in typeGroups and groupName is in globalMainTypes, match by exact name
     if (groupTypes.length === 0 && globalMainTypes.includes(groupName)) {
       groupTypes = policyTypes.filter(pt => pt.name === groupName);
     }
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


  const SortIcon = ({ field }) => {
    if (sortField !== field) return <ChevronUp className="w-3 h-3 opacity-20" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-3 h-3 text-primary" />
      : <ChevronDown className="w-3 h-3 text-primary" />;
  };

  const getPolicyTypeTextClass = (typeName) => {
    const normalized = String(typeName || '').toLocaleLowerCase('tr-TR');
    if (normalized.includes('trafik')) return 'text-blue-600';
    if (normalized.includes('kasko')) return 'text-emerald-600';
    if (normalized.includes('dask')) return 'text-orange-600';
    if (normalized.includes('sağlık') || normalized.includes('tamamlayıcı')) return 'text-pink-600';
    if (normalized.includes('imm') || normalized.includes('sorumluluk') || normalized.includes('mesuliyet')) return 'text-violet-600';
    if (normalized.includes('konut')) return 'text-amber-700';
    return 'text-slate-700';
  };

  // Prim toplamları: ek şubeli kullanıcı yalnızca kendi (birincil) şubesinin primini görür
  const totalsRecords = totalsBranchScopeId
    ? allFilteredAndSorted.filter(r => r.branch_id === totalsBranchScopeId)
    : allFilteredAndSorted;

  // Calculate positive premiums (non-cancelled) — filtered
  const totalPositivePremium = totalsRecords.reduce((sum, r) => {
    const primTRY = getPrimTRY(r);
    return primTRY > 0 ? sum + primTRY : sum;
  }, 0);

  // Calculate cancelled premiums (negative) — filtered
  const totalCancelledPremium = totalsRecords.reduce((sum, r) => {
    const primTRY = getPrimTRY(r);
    return primTRY < 0 ? sum + Math.abs(primTRY) : sum;
  }, 0);

  // Brüt prim = positive premiums - cancelled premiums
  const totalBrutPremium = totalPositivePremium - totalCancelledPremium;

  const formatDateTR = (dateStr) => {
    if (!dateStr) return '-';
    const isoStr = String(dateStr).includes('Z') ? dateStr : dateStr + 'Z';
    const date = new Date(isoStr);
    if (isNaN(date.getTime())) return '-';
    
    const istanbulTime = new Date(date.getTime() + 3 * 60 * 60 * 1000);
    
    const day = String(istanbulTime.getUTCDate()).padStart(2, '0');
    const month = String(istanbulTime.getUTCMonth() + 1).padStart(2, '0');
    const year = istanbulTime.getUTCFullYear();
    
    return `${day}-${month}-${year}`;
  };

  // Format premium for display (show negative for cancelled policies)
  const formatPremium = (prim) => {
    if (prim < 0) {
      return `−${formatWholeNumber(Math.abs(prim))} TL`;
    }
    return `${formatWholeNumber(prim)} TL`;
  };

  const statusCounts = {
    completed: recordsWithoutStatusFilter.filter(r => r.extraction_status === 'completed').length,
    pending: recordsWithoutStatusFilter.filter(r => r.extraction_status === 'pending').length,
    processing: recordsWithoutStatusFilter.filter(r => r.extraction_status === 'processing').length,
    failed: recordsWithoutStatusFilter.filter(r => r.extraction_status === 'failed').length,

    pending_type: recordsWithoutStatusFilter.filter(r => r.extraction_status === 'pending_type').length,
    duplicate: recordsWithoutStatusFilter.filter(r => r.extraction_status === 'duplicate').length,
    incomplete: recordsWithoutStatusFilter.filter(r => r.extraction_status !== 'completed' && r.extraction_status !== 'duplicate').length,
  };

  const handlePullRefresh = async () => {
    await loadData();
  };

  return (
    <PullToRefresh onRefresh={handlePullRefresh}>
    <div className="p-4 md:p-6 space-y-4 max-w-full">
      <div className="flex items-center justify-between">
        <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg md:text-3xl lg:text-4xl font-bold text-foreground">Poliçeler</h1>
              {user && (
                <Button
                  size="sm"
                  onClick={() => setShowUpload(v => !v)}
                  className="gap-2 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white shadow-md shadow-blue-500/30 h-9 md:h-10 px-4 font-semibold"
                >
                  {showUpload ? <X className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                  {showUpload ? 'Kapat' : 'PDF Yükle'}
                </Button>
              )}
            </div>
            <p className="text-muted-foreground text-[10px] md:text-sm lg:text-base mt-0.5">
              {allFilteredAndSorted.length} kayıt ({allFilteredAndSorted.length > 0 ? startIndex + 1 : 0}-{Math.min(endIndex, allFilteredAndSorted.length)})
              {statusCounts.duplicate > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/duplicates')}
                  className="ml-2 text-[10px] md:text-xs font-medium text-slate-500 hover:text-slate-800 underline decoration-dotted"
                  title="Mükerrer kayıtlar sayfasını aç"
                >
                  (+{statusCounts.duplicate} mükerrer)
                </button>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-xs text-amber-700">Şüpheli Poliçe/Zeyil: {suspiciousZeyilRecords.length}</p>
              {suspiciousZeyilRecords.length > 0 && (
                <Button
                  variant={filterAudit === 'suspicious_zeyil' ? 'default' : 'outline'}
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setFilterAudit(filterAudit === 'suspicious_zeyil' ? 'all' : 'suspicious_zeyil')}
                >
                  {filterAudit === 'suspicious_zeyil' ? 'Şüpheli filtre açık' : 'Şüphelileri göster'}
                </Button>
              )}
            </div>
          </div>
        <div className="flex gap-2 items-center flex-wrap">
          {selectedIds.size > 0 && (
            <Button 
              variant="destructive" 
              size="sm" 
              onClick={handleDeleteSelected}
              disabled={deletingSelected}
              className="gap-2"
            >
              <Trash2 className="w-4 h-4" />
              {deletingSelected ? `Siliniyor (${selectedIds.size})...` : `Seçilenleri Sil (${selectedIds.size})`}
            </Button>
          )}
          <Select value={String(pageSize)} onValueChange={(val) => {
            setPageSize(Number(val));
            try { localStorage.setItem('policiesPageSize', val); } catch {}
          }}>
            <SelectTrigger className="w-24 md:w-32 h-8 md:h-9 text-xs md:text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10 kayıt</SelectItem>
              <SelectItem value="25">25 kayıt</SelectItem>
              <SelectItem value="50">50 kayıt</SelectItem>
              <SelectItem value="100">100 kayıt</SelectItem>
              <SelectItem value="200">200 kayıt</SelectItem>
              <SelectItem value="500">500 kayıt</SelectItem>
              <SelectItem value="1000">1000 kayıt</SelectItem>
            </SelectContent>
          </Select>
          {user?.role === 'admin' && (
            <Button variant="outline" size="sm" onClick={handleCleanupDuplicates} disabled={cleanupDupLoading} className="hidden md:inline-flex text-xs border-orange-200 text-orange-700 hover:bg-orange-50">
              {cleanupDupLoading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Zap className="w-4 h-4 mr-1" />}
              Duplicates Temizle
            </Button>
          )}
          {user?.role === 'admin' && (
            <div className="hidden md:flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => handleBackfillFolders('reset')} disabled={backfillLoading} className="text-xs border-blue-200 text-blue-700 hover:bg-blue-50">
                {backfillLoading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1" />}
                Klasörleri Sıfırla
              </Button>
              {backfillProgress && (
                <span className="text-xs text-blue-600 font-medium">
                  {backfillProgress.processed}/{backfillProgress.total} ({backfillProgress.updated} güncellendi)
                </span>
              )}
            </div>
          )}
          {user?.role === 'admin' && (
            <Button variant="outline" size="sm" onClick={() => loadData(0, false)}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Yenile
            </Button>
          )}
        </div>
      </div>

      {showUpload && user && (
        <UploadPanel
          branches={branches}
          companies={companies}
          policyTypes={policyTypes}
          user={user}
          onUploaded={loadData}
        />
      )}

      <PendingDuplicatesPanel
        records={records}
        onView={setSelectedRecord}
        onDelete={async (rec) => {
          await base44.entities.PolicyRecord.delete(rec.id);
          toast.success('Mükerrer kayıt silindi');
          await loadData();
        }}
      />

      {suspiciousZeyilRecords.length > 0 && (
        <Card className="border border-amber-200 bg-amber-50/60 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-sm font-semibold text-amber-900">Şüpheli Poliçe/Zeyil Kayıtları</h2>
                <p className="text-xs text-amber-700 mt-1">Bu listedekileri tek tek açıp kontrol edebilirsin.</p>
              </div>
              <Button
                variant={filterAudit === 'suspicious_zeyil' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilterAudit(filterAudit === 'suspicious_zeyil' ? 'all' : 'suspicious_zeyil')}
              >
                {filterAudit === 'suspicious_zeyil' ? 'Filtre açık' : 'Sadece bunları göster'}
              </Button>
            </div>
            <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {suspiciousZeyilRecords.slice(0, 12).map((record) => {
                const fullRecord = records.find((item) => item.id === record.id);
                return (
                  <button
                    key={record.id}
                    type="button"
                    onClick={() => fullRecord && setSelectedRecord(fullRecord)}
                    className="rounded-lg border border-amber-200 bg-white p-3 text-left hover:bg-amber-50 transition-colors"
                  >
                    <div className="text-xs font-semibold text-amber-800">{record.company_name}</div>
                    <div className="mt-1 text-sm font-medium text-slate-900">{record.file_name}</div>
                    <div className="mt-1 text-xs text-slate-600">{record.branch_name} • {record.policy_type_name}</div>
                    <div className="mt-2 text-xs text-slate-700">{record.description}</div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Total Premium */}
      <Card className="border-0 shadow-sm bg-gradient-to-r from-primary/5 to-primary/10">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-muted-foreground text-[10px] md:text-sm">Toplam Brüt Prim</p>
              <div className="text-lg md:text-3xl font-bold text-primary mt-0.5">
                {loading ? <Loader2 className="w-5 h-5 animate-spin text-primary mt-1" /> : `${formatWholeNumber(totalBrutPremium)} TL`}
              </div>
              <p className="text-[9px] md:text-xs text-muted-foreground mt-0.5">Pozitif: {loading ? '-' : `${formatWholeNumber(totalPositivePremium)} TL`}</p>
            </div>
            <div className="text-center">
              <p className="text-muted-foreground text-[10px] md:text-sm">İptal Primleri</p>
              <div className="text-lg md:text-3xl font-bold text-red-600 mt-0.5">
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : `−${formatWholeNumber(totalCancelledPremium)} TL`}
              </div>
            </div>
            <div className="text-right">
              <p className="text-muted-foreground text-[10px] md:text-sm">Filtrelenen Kayıtlar</p>
              <div className="text-lg md:text-2xl font-semibold text-foreground mt-0.5 flex justify-end">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : totalsRecords.length}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 md:gap-4 mt-3 pt-3 md:mt-4 md:pt-4 border-t border-primary/10">
            {[
              { status: 'completed', label: 'Ok', count: statusCounts.completed, icon: CheckCircle, bg: 'bg-green-100/50', activeBg: 'bg-green-200 ring-2 ring-green-400', text: 'text-green-700' },
              { status: 'pending', label: 'Bek', count: statusCounts.pending, icon: Clock, bg: 'bg-amber-100/50', activeBg: 'bg-amber-200 ring-2 ring-amber-400', text: 'text-amber-600' },
              { status: 'processing', label: 'İşl', count: statusCounts.processing, icon: Loader2, bg: 'bg-blue-100/50', activeBg: 'bg-blue-200 ring-2 ring-blue-400', text: 'text-blue-600', spin: true },
              { status: 'failed', label: 'Hata', count: statusCounts.failed, icon: AlertCircle, bg: 'bg-red-100/50', activeBg: 'bg-red-200 ring-2 ring-red-400', text: 'text-red-600' },

              { status: 'pending_type', label: 'Tür', count: statusCounts.pending_type, icon: Clock, bg: 'bg-purple-100/50', activeBg: 'bg-purple-200 ring-2 ring-purple-400', text: 'text-purple-600' },
              { status: 'incomplete', label: 'Eksik', count: statusCounts.incomplete, icon: AlertCircle, bg: 'bg-slate-100', activeBg: 'bg-slate-200 ring-2 ring-slate-400', text: 'text-slate-700' },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = filterStatus === item.status;
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => setFilterStatus(isActive ? 'all' : item.status)}
                  className={`flex items-center gap-1 px-1.5 py-0.5 md:px-2.5 md:py-1 rounded-md cursor-pointer transition-all ${isActive ? item.activeBg : item.bg} ${item.text}`}
                >
                  <Icon className={`w-3 h-3 md:w-4 md:h-4 ${item.spin && item.count > 0 ? 'animate-spin' : ''}`} />
                  <span className="text-[10px] md:text-sm font-medium">{item.label}: {loading ? '-' : item.count}</span>
                </button>
              );
            })}
            {(user?.role === 'admin' || user?.role === 'operator') && statusCounts.incomplete > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleBulkFillIncomplete}
                disabled={bulkFilling}
                className="gap-1.5 text-xs h-7 border-slate-300 text-slate-700 hover:bg-slate-100"
                title="Eksik alanlara sahip tüm kayıtları kuyruğa al"
              >
                <Zap className={`w-3.5 h-3.5 ${bulkFilling ? 'animate-spin' : ''}`} />
                {bulkFilling ? 'Kuyruğa alınıyor...' : 'Eksikleri Tamamla'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Filters & Column Manager */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-2 md:p-4">
          <div className="grid grid-cols-2 gap-1.5 md:flex md:flex-wrap md:gap-3 md:items-end">
            <div className="relative col-span-2 md:col-span-1 md:flex-1 md:min-w-48">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 md:w-4 md:h-4 text-muted-foreground" />
              <Input
                placeholder="Ara..."
                className="pl-8 md:pl-9 h-8 md:h-9 text-xs md:text-sm w-full"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Select value={filterYear} onValueChange={setFilterYear}>
             <SelectTrigger className="w-full md:w-28 h-8 md:h-9 text-xs md:text-sm">
               <SelectValue placeholder="Yıl" />
             </SelectTrigger>
             <SelectContent>
               <SelectItem value="all">Tüm Yıllar</SelectItem>
               {availableYears.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
             </SelectContent>
            </Select>
            <Select value={filterMonth} onValueChange={setFilterMonth}>
             <SelectTrigger className="w-full md:w-32 h-8 md:h-9 text-xs md:text-sm">
               <SelectValue placeholder="Ay" />
             </SelectTrigger>
             <SelectContent>
               <SelectItem value="all">Tüm Aylar</SelectItem>
               {MONTHS_TR.map((m, i) => <SelectItem key={i} value={String(i)}>{m}</SelectItem>)}
             </SelectContent>
            </Select>
            <Select value={filterDateField} onValueChange={setFilterDateField}>
               <SelectTrigger className="w-full md:w-36 h-8 md:h-9 text-xs md:text-sm">
                 <SelectValue />
               </SelectTrigger>
               <SelectContent>
                 <SelectItem value="created">Eklenme Tarihi</SelectItem>
                 <SelectItem value="tanzim">Tanzim Tarihi</SelectItem>
               </SelectContent>
             </Select>
            <Select value={filterDatePreset} onValueChange={(val) => {
               setFilterDatePreset(val);
               const [start, end] = getDateRange(val);
               applyDateRange(start, end);
             }}>
               <SelectTrigger className="w-full md:w-40 h-8 md:h-9 text-xs md:text-sm">
                 <SelectValue placeholder="Tarih Aralığı" />
               </SelectTrigger>
               <SelectContent>
                 <SelectItem value="all">Tüm Tarihler</SelectItem>
                 <SelectItem value="today">Bugün</SelectItem>
                 <SelectItem value="week">Son 7 Gün</SelectItem>
                 <SelectItem value="month">Bu Ay</SelectItem>
                 <SelectItem value="lastMonth">Geçen Ay</SelectItem>
                 {filterDatePreset === 'custom' && <SelectItem value="custom">Özel Aralık</SelectItem>}
               </SelectContent>
             </Select>
            <Select value={filterBranch} onValueChange={setFilterBranch}>
              <SelectTrigger className="w-full md:w-40 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Şube" />
              </SelectTrigger>
              <SelectContent>
                {(() => {
                  const isAdminOrMerkez = user?.role === 'admin' || (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';
                  const userBranchId = user?.branch_id || user?.data?.branch_id;
                  const extraIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
                  const allowedIds = new Set([userBranchId, ...extraIds].filter(Boolean));
                  const showAll = isAdminOrMerkez || extraIds.length > 0;
                  return (
                    <>
                      {showAll && (
                        <>
                          <SelectItem value="all">Tüm Şubeler</SelectItem>
                          {isAdminOrMerkez && <SelectItem value="__empty__">Boş Olanlar</SelectItem>}
                        </>
                      )}
                      {branches
                        .filter(b => isAdminOrMerkez ? true : allowedIds.has(b.id))
                        .map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                    </>
                  );
                })()}
                </SelectContent>
                </Select>
                <Select value={filterFolder} onValueChange={setFilterFolder}>
                <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm">
                 <SelectValue placeholder="Klasör" />
                </SelectTrigger>
                <SelectContent>
                 <SelectItem value="all">Tüm Klasörler</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
                {availableFolders.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterCompany} onValueChange={setFilterCompany}>
              <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Şirket" />
              </SelectTrigger>
              <SelectContent>
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              {companies.map(c => (
                <SelectItem key={c.id} value={c.id}>
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-lg bg-primary/5 flex items-center justify-center border border-primary/10 overflow-hidden shrink-0">
                      <CompanyLogo name={c.name} className="w-4 h-4" />
                    </div>
                    <span>{c.name}</span>
                  </div>
                </SelectItem>
              ))}
              </SelectContent>
            </Select>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Ana Tür" />
              </SelectTrigger>
              <SelectContent className="max-h-[28rem]">
                <SelectItem value="all">Tüm Ana Türler</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
                {/* Global Main Types */}
                {globalMainTypes.length > 0 && (
                  <>
                    {globalMainTypes.map(name => (
                      <SelectItem key={`global:${name}`} value={`group:${name}`}>
                        {name}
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
            <Select value={filterDocumentType} onValueChange={setFilterDocumentType}>
              <SelectTrigger className="w-full md:w-36 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Poliçe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Belgeler</SelectItem>
                <SelectItem value="Poliçe">Poliçe</SelectItem>
                <SelectItem value="Zeyil">Zeyil</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterZeyil} onValueChange={setFilterZeyil}>
              <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Zeyil" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Zeyiller</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
                <SelectItem value="__undefined__">⚠️ Tanımsız Zeyiller</SelectItem>
                <SelectItem value="plus">Artı Primli</SelectItem>
                <SelectItem value="minus">Eksi Primli</SelectItem>
                <SelectItem value="zero">Pirimsiz</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterZeyilNo} onValueChange={setFilterZeyilNo}>
              <SelectTrigger className="w-full md:w-32 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Z.No" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Z.No</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
                {availableZeyilNos.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterDescription} onValueChange={setFilterDescription}>
              <SelectTrigger className="w-full md:w-36 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Açıklama" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Açıklamalar</SelectItem>
                <SelectItem value="__filled__">Dolu Olanlar</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setFilterBranch('all');
                setFilterCompany('all');
                setFilterType('all');
                setFilterStatus('all');
                setFilterYear('all');
                setFilterMonth('all');
                setFilterDocumentType('all');
                setFilterZeyil('all');
                setFilterAudit('all');
                setFilterStartDate('');
                setFilterEndDate('');
                setFilterFolder('all');
                setFilterZeyilNo('all');
                setFilterDescription('all');
                setFilterDateField('created');
                setFilterDatePreset('all');
              }}
              className="w-full md:w-auto gap-1 text-xs h-8 md:h-9 border-slate-300 text-slate-600 hover:bg-slate-100"
              title="Tüm filtreleri sıfırla"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Sıfırla
            </Button>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
               <SelectTrigger className="w-full md:w-40 h-8 md:h-9 text-xs md:text-sm">
                 <SelectValue placeholder="Durum" />
               </SelectTrigger>
               <SelectContent>
                 <SelectItem value="all">Tüm Durumlar</SelectItem>
                 <SelectItem value="incomplete">Tamamlanmayanlar</SelectItem>
                 <SelectItem value="retryable">Yeniden Çalıştırılabilir</SelectItem>
                 <SelectItem value="completed">Ok</SelectItem>
                 <SelectItem value="pending">Bekliyor</SelectItem>
                 <SelectItem value="pending_type">Tür Bek</SelectItem>
                 <SelectItem value="processing">İşleniyor</SelectItem>
                 <SelectItem value="failed">Hatalı</SelectItem>
                 <SelectItem value="duplicate">Mükerrer</SelectItem>
               </SelectContent>
             </Select>
            {(user?.role === 'admin' || user?.role === 'operator') && (() => {
              const retryableCount = getRetryableRecords().length;
              return (
                <>
                  <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBulkRetry}
                  disabled={bulkRetrying || retryableCount === 0}
                  className="gap-2"
                  title={retryableCount === 0 ? 'Yeniden çalıştırılacak hatalı/işleniyor kayıt yok' : `${retryableCount} kayıt yeniden çalıştırılacak`}
                >
                  <RefreshCw className={`w-4 h-4 ${bulkRetrying ? 'animate-spin' : ''}`} />
                  {bulkRetrying ? 'Toplu Yeniden Çalıştırılıyor...' : `Toplu Yeniden Çalıştır${retryableCount > 0 ? ` (${retryableCount})` : ''}`}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleStopAll}
                  disabled={stopping}
                  className="gap-2 border-red-200 text-red-700 hover:bg-red-50"
                >
                  <StopCircle className={`w-4 h-4 ${stopping ? 'animate-spin' : ''}`} />
                  {stopping ? 'Durduruluyor...' : 'Durdur'}
                </Button>
              </>
              );
            })()}
            </div>
            </CardContent>
            </Card>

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
      <Card className="border-0 shadow-sm overflow-hidden flex flex-col">
        {/* Pagination (Top) */}
        <PaginationBar currentPage={currentPage} totalPages={totalPages} totalCount={allFilteredAndSorted.length} startIndex={startIndex} endIndex={endIndex} onPageChange={setCurrentPage} />

        {/* Mobile card view */}
        <div className="md:hidden p-2 space-y-2">
          {loading ? (
            <div className="py-16 text-center text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
              <p className="text-sm">Veriler yükleniyor...</p>
            </div>
          ) : filteredAndSorted.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">Kayıt bulunamadı</p>
            </div>
          ) : (
            filteredAndSorted.map(r => (
              <MobilePolicyCard
                key={r.id}
                record={r}
                isSelected={selectedIds.has(r.id)}
                isSuspicious={suspiciousZeyilIds.has(r.id)}
                onToggleSelect={(id) => {
                  setSelectedIds(prev => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id); else next.add(id);
                    return next;
                  });
                }}
                onView={setSelectedRecord}
                onRetry={handleRetry}
                onDelete={setRecordToDelete}
                getPrimTRY={getPrimTRY}
                formatWholeNumber={formatWholeNumber}
                user={user}
                processingIds={processingIds}
                typeGroups={typeGroups}
                getPolicyTypeTextClass={getPolicyTypeTextClass}
              />
            ))
          )}
        </div>

        {/* Desktop table view */}
        <div className="hidden md:block overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full text-[10px] md:text-[11px] lg:text-xs policies-table">
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
              <tr className="uppercase tracking-wider text-[8px] md:text-[10px] text-slate-600 font-semibold">
                <th className="py-2 px-1 md:px-2 w-10">
                  <input
                    type="checkbox"
                    className="w-4 h-4 cursor-pointer"
                    checked={selectedIds.size > 0 && selectedIds.size === filteredAndSorted.length}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(new Set(filteredAndSorted.map(r => r.id)));
                      else setSelectedIds(new Set());
                    }}
                    title="Tümünü seç"
                  />
                </th>
                <th className="py-2 px-1 md:px-2 w-10 text-center">No</th>
                <th className="text-left py-2 px-2 md:px-3 cursor-pointer hover:text-slate-900" onClick={() => handleSort('file_name')}>Dosya / Şube</th>
                <th className="text-left py-2 px-2 md:px-3">Sigortalı / Poliçe No</th>
                <th className="text-left py-2 px-2 md:px-3 cursor-pointer hover:text-slate-900" onClick={() => handleSort('company_name')}>Şirket / Ana Tür</th>
                <th className="text-left py-2 px-2 md:px-3">Belge / Zeyil</th>
                <th className="text-left py-2 px-2 md:px-3">Tanzim / Başlangıç</th>
                <th className="text-left py-2 px-2 md:px-3">Plaka</th>
                <th className="text-left py-2 px-2 md:px-3 w-[200px]">Açıklama</th>
                <th className="text-right py-2 px-2 md:px-3 cursor-pointer hover:text-slate-900" onClick={() => handleSort('prim')}>Prim</th>
                <th className="py-2 px-2 md:px-3 w-16 text-center">Durum</th>
                <th className="py-2 px-2 md:px-3 w-24">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={100} className="py-16 text-center text-muted-foreground"><Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" /><p>Veriler yükleniyor...</p></td></tr>
              ) : filteredAndSorted.length === 0 ? (
                <tr><td colSpan={100} className="py-16 text-center text-muted-foreground"><FileText className="w-12 h-12 mx-auto mb-3 opacity-30" /><p>Kayıt bulunamadı</p></td></tr>
              ) : filteredAndSorted.map((r, idx) => {
                const status = STATUS_CONFIG[r.extraction_status] || STATUS_CONFIG.pending;
                return (
                  <PolicyDualRow
                    key={r.id}
                    record={r}
                    rowNumber={branchRowNumberMap[r.id]}
                    status={status}
                    isSelected={selectedIds.has(r.id)}
                    isSuspicious={suspiciousZeyilIds.has(r.id)}
                    onToggleSelect={(id) => {
                      setSelectedIds(prev => {
                        const next = new Set(prev);
                        if (next.has(id)) next.delete(id); else next.add(id);
                        return next;
                      });
                    }}
                    onView={setSelectedRecord}
                    onRetry={handleRetry}
                    onDelete={setRecordToDelete}
                    user={user}
                    uploaderName={r.uploaded_by ? (userNameByEmail[String(r.uploaded_by).toLowerCase()] || r.uploaded_by) : ''}
                    processingIds={processingIds}
                    typeGroups={typeGroups}
                    getPrimTRY={getPrimTRY}
                    formatWholeNumber={formatWholeNumber}
                    formatDateTR={formatDateTR}
                    getPolicyTypeTextClass={getPolicyTypeTextClass}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
        {/* eski tek-satır tablo (kaldırıldı) */}
        {false && (
        <div className="hidden">
          <table>
            <thead>
              <tr>
                {visibleColumns.find(c => c === 'file_name') && (
                  <th className="text-center py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '12%' }} onClick={() => handleSort('file_name')}>
                    <div className="flex items-center justify-center gap-0.5">DOSYA <SortIcon field="file_name" /></div>
                  </th>
                )}
                {visibleColumns.find(c => c === 'folder_name') && (
                  <th className="text-center py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '10%' }} onClick={() => handleSort('folder_path')}>
                    <div className="flex items-center justify-center gap-0.5">KLASÖR <SortIcon field="folder_path" /></div>
                  </th>
                )}
                {visibleColumns.find(c => c === 'branch_name') && (
                  <th className="text-center py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '8%' }} onClick={() => handleSort('branch_name')}>
                    <div className="flex items-center justify-center gap-0.5">ŞUBE <SortIcon field="branch_name" /></div>
                  </th>
                )}
                {visibleColumns.find(c => c === 'company_name') && (
                  <th className="text-center py-1 px-0 md:py-3 md:px-1 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '9%' }} onClick={() => handleSort('company_name')}>
                    <div className="flex items-center justify-center gap-0.5">ŞİRKET <SortIcon field="company_name" /></div>
                  </th>
                )}
                 {visibleColumns.find(c => c === 'policy_type_name') && (
                   <th className="text-center py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '6%' }} onClick={() => handleSort('policy_type_name')}>
                     <div className="flex items-center justify-center gap-0.5">ANA TÜR <SortIcon field="policy_type_name" /></div>
                   </th>
                 )}

                 {visibleColumns.filter(col => typeof col === 'object').map(col => {
                   const label = col.label.trim().toLocaleLowerCase('tr-TR');
                   const isPrim = label.includes('prim') || label.includes('brüt');
                   const isPlaka = label.includes('plaka');
                   const isSigortali = label.includes('sigortalı') || label.includes('sigortali') || label.includes('ad');
                   const isAciklama = label.includes('açıklama') || label.includes('aciklama');
                   const isZeyilNo = label === 'z.no';
                   const width = isZeyilNo ? '4%' : isPrim ? '8%' : isPlaka ? '8%' : isSigortali ? '12%' : isAciklama ? '22%' : '8%';
                   const sortKey = isPrim ? 'prim' : col.subColumns?.[0] ? `extracted_${col.subColumns[0]}` : '';
                   return (
                     <th 
                       key={col.label} 
                       className={`py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px] ${isPrim ? 'text-center md:text-right' : 'text-center'}`} 
                       style={{ width }}
                       onClick={() => sortKey && handleSort(sortKey)}
                       >
                       <div className={`flex items-center gap-1 ${isPrim ? 'md:justify-end' : 'justify-center'}`}>
                         {col.label.trim()}
                         {sortKey && <SortIcon field={sortKey} />}
                       </div>
                     </th>
                   );
                 })}

                <th className="text-center py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '7%' }} onClick={() => handleSort('extraction_status')}>
                  <div className="flex items-center justify-center gap-0.5">DURUM <SortIcon field="extraction_status" /></div>
                </th>
                <th className="text-center py-1 px-1 md:py-3 md:px-3 font-semibold text-slate-600 cursor-pointer hover:text-slate-900 uppercase tracking-wider text-[6px] md:text-[10px] lg:text-[11px]" style={{ width: '7%' }} onClick={() => handleSort('created_date')}>
                  <div className="flex items-center justify-center gap-0.5">TARİH <SortIcon field="created_date" /></div>
                </th>
                <th className="py-1 px-1 md:py-3 md:px-3" style={{ width: '9%' }}></th>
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
                const isSelected = selectedIds.has(r.id);
                return (
                  <tr key={r.id} className={`border-b border-slate-200 hover:bg-slate-50/80 transition-colors ${isSelected ? 'bg-blue-100/50' : ''} ${suspiciousZeyilIds.has(r.id) ? 'bg-amber-50/80' : ''} ${r.extraction_status === 'processing' ? 'animate-pulse bg-blue-50/50' : r.extraction_status === 'pending' ? 'bg-amber-50/30' : ''} text-[10px] md:text-[11px] lg:text-xs`}>
                    <td className="py-1.5 px-1 md:py-2 md:px-2 w-10">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 cursor-pointer"
                        checked={isSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(new Set([...selectedIds, r.id]));
                          } else {
                            const newSet = new Set(selectedIds);
                            newSet.delete(r.id);
                            setSelectedIds(newSet);
                          }
                        }}
                      />
                    </td>
                    {visibleColumns.find(c => c === 'file_name') && (
                       <td className="py-1.5 px-1 md:py-2 md:px-2 max-w-[250px]">
                         <div className="flex items-center gap-1">
                           <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                           <span className="text-slate-800 font-medium truncate text-[10px] md:text-[11px] lg:text-xs" title={r.file_name}>
                             {(r.file_name || 'Adsız').split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(' ')}
                           </span>
                         </div>
                       </td>
                     )}
                    {visibleColumns.find(c => c === 'folder_name') && (
                       <td className="py-1.5 px-1 md:py-2 md:px-2">
                         <span className="text-slate-600 break-words line-clamp-2 text-[10px] md:text-[11px] lg:text-xs" title={r.folder_path ? r.folder_path.split(/[/\\]/).filter(Boolean).pop() : ''}>
                           {r.folder_path ? r.folder_path.split(/[/\\]/).filter(Boolean).pop() : '—'}
                         </span>
                       </td>
                     )}
                    {visibleColumns.find(c => c === 'branch_name') && (
                     <td className="py-1.5 px-1 md:py-2 md:px-2">
                       <span className="text-slate-700 break-words line-clamp-2 block">{r.branch_name || '-'}</span>
                      </td>
                    )}
                    {visibleColumns.find(c => c === 'company_name') && (
                       <td className="py-1.5 px-0 md:py-2 md:px-1 text-left text-slate-600"><span className="break-words line-clamp-2 block">{r.company_name || '-'}</span></td>
                     )}
                     {visibleColumns.find(c => c === 'policy_type_name') && (
                       <td className="py-1.5 px-1 md:py-2 md:px-2">
                         <span className={`text-[10px] md:text-[11px] lg:text-xs font-semibold break-words line-clamp-2 block ${getPolicyTypeTextClass(r.policy_type_name)}`}>
                           {(Object.entries(typeGroups || {}).find(([, types]) => {
                             const rName = String(r.policy_type_name || '').trim().toLocaleLowerCase('tr-TR');
                             if (!rName) return false;
                             return types.some(t => {
                               const tName = String(t || '').trim().toLocaleLowerCase('tr-TR');
                               if (!tName) return false;
                               return tName === rName || rName.includes(tName) || tName.includes(rName);
                             });
                           })?.[0] || r.policy_type_name || '-').toLocaleUpperCase('tr-TR')}
                         </span>
                       </td>
                     )}

                     {visibleColumns.filter(col => typeof col === 'object').map(group => {
                        const isPrimGroup = group.subColumns.some(sc => sc.includes('prim') || sc.includes('brut'));
                        const values = group.subColumns.map(subCol => {
                          if (subCol === 'document_type') return r.document_type;
                            if (subCol === 'zeyil_type') {
                              if (!r.zeyil_type || !['plus', 'minus', 'zero'].includes(r.zeyil_type)) return r.extracted_data?.police_zeyil_adi || '—';
                              const catLabel = r.zeyil_type === 'plus' ? 'Artı Primli' : r.zeyil_type === 'minus' ? 'Eksi Primli' : 'Pirimsiz';
                              return catLabel;
                            }
                          return r.extracted_data?.[subCol];
                        }).filter(v => v != null);
                        let displayValue = values.length > 0 ? String(values[0]) : "—";
                        let isNumber = false;

                        const isAutoAssigned = group.subColumns.includes('document_type') && r.extracted_data?._auto_assigned_document_type;

                        if (isPrimGroup) {
                          const primTRY = getPrimTRY(r);
                          const paraBirimi = r.extracted_data?.['para_birimi'];
                          const rawPrim = r.extracted_data?.['brüt_prim'];
                          const hasPrimData = rawPrim !== null && rawPrim !== undefined && rawPrim !== '';
                          if (hasPrimData) {
                            displayValue = primTRY < 0 
                              ? `−${formatWholeNumber(Math.abs(primTRY))} TL`
                              : formatWholeNumber(primTRY) + ' TL';
                          } else {
                            displayValue = "—";
                          }
                          isNumber = true;
                        } else if (values.length > 0 && typeof values[0] === 'number') {
                          displayValue = formatWholeNumber(values[0]);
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

                        const paraBirimi = isPrimGroup ? String(r.extracted_data?.['para_birimi'] || 'TRY').trim().toUpperCase() : 'TRY';
                        const isDovizli = isPrimGroup && !['TRY', 'TL', 'TR'].includes(paraBirimi);

                        const isTanzimColumn = group.subColumns.some(sc => sc.includes('tanzim'));
                        const isBaslangicColumn = !isTanzimColumn && group.subColumns.some(sc => sc.includes('baslangic') || sc.includes('başlang'));
                        const isZeyilNoColumn = !isTanzimColumn && !isBaslangicColumn && group.subColumns.some(sc => sc.includes('zeyil_no'));
                        const isPlakaColumn = group.subColumns.some(sc => sc.includes('plaka'));
                        const isWideColumn = isTanzimColumn || isZeyilNoColumn;

                        // Normalize plaka: strip all whitespace
                        if (isPlakaColumn && displayValue !== '—' && values.length > 0) {
                          displayValue = String(values[0]).replace(/[\s-]+/g, '').toUpperCase();
                        }
                        return (
                          <td key={group.label} className={`py-1.5 px-1 md:py-2 md:px-2 ${isPlakaColumn ? '' : 'overflow-hidden'} ${isPrimGroup ? 'text-left md:text-right' : 'text-left'} ${isZeyilNoColumn ? 'max-w-[30px]' : ''} ${isAutoAssigned ? 'bg-yellow-50' : ''}`}>
                            <span
                              className={`block pr-0.5 ${isPlakaColumn ? 'font-inter text-base font-extrabold tracking-wider whitespace-nowrap' : 'break-words line-clamp-2 leading-[1.45] py-px'} ${isPrimGroup && displayValue !== '—' ? `font-semibold text-[11px] md:text-xs lg:text-sm md:text-right ${getPrimTRY(r) < 0 ? 'text-red-600' : isDovizli ? 'text-blue-600' : 'text-slate-900'}` : 'text-[10px] md:text-[11px] lg:text-xs'} ${isAutoAssigned ? 'text-yellow-700 font-semibold' : !isPrimGroup && values.length === 0 ? "text-slate-400" : !isPrimGroup ? "text-slate-700" : ""}`}
                              title={isAutoAssigned ? 'Otomatik atandı — kontrol edin' : values.length > 0 ? String(values[0]) : undefined}
                            >
                              {isAutoAssigned && '⚠️ '}{displayValue}
                              
                            </span>
                          </td>
                        );
                      })}

                    <td className="py-1.5 px-1 md:py-2 md:px-2">
                      <div className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] md:text-[10px] lg:text-[11px] font-semibold tracking-wide ${status.bg} ${status.color}`}>
                        <StatusIcon className={`w-3 h-3 ${status.spin ? 'animate-spin' : ''}`} />
                        {status.label}
                      </div>
                    </td>
                    <td className="py-1.5 px-1 md:py-2 md:px-2 text-slate-600">
                      {formatDateTR(r.created_date)}
                    </td>
                    <td className="py-1.5 px-1 md:py-2 md:px-2">
                      <div className="flex items-center gap-0.5">
                        {suspiciousZeyilIds.has(r.id) && (
                          <span className="inline-flex h-7 items-center rounded-md bg-amber-100 px-2 text-[10px] font-semibold text-amber-800 mr-1">
                            Şüpheli
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setSelectedRecord(r)}
                          title="Detayları Gör"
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
                            title="Yeniden Çıkar"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${processingIds.has(r.id) ? 'animate-spin' : ''}`} />
                          </Button>
                        )}
                        {user?.role === 'admin' && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-500 hover:text-red-600"
                            onClick={() => setRecordToDelete(r)}
                            title="Kaydı Sil"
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
        )}
        
        {/* Pagination (Bottom) */}
        <PaginationBar currentPage={currentPage} totalPages={totalPages} totalCount={allFilteredAndSorted.length} startIndex={startIndex} endIndex={endIndex} onPageChange={setCurrentPage} />
      </Card>

      {selectedRecord && (
       <PolicyDetailModal
         record={selectedRecord}
         policyTypes={policyTypes}
         companies={companies}
         typeGroups={typeGroups}
         globalMainTypes={globalMainTypes}
         onClose={() => setSelectedRecord(null)}
         onRefresh={loadData}
       />
      )}

      <DuplicateCleanupModal duplicateResult={duplicateResult} onClose={() => setDuplicateResult(null)} />

      <AlertDialog open={!!recordToDelete} onOpenChange={(open) => !open && setRecordToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>Kaydı Sil</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="font-medium">{recordToDelete?.file_name}</span> dosyasının kaydını silmek istediğinize emin misiniz? Bu işlem geri alınamaz.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2 pt-4">
            <AlertDialogCancel>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteConfirm} className="bg-red-500 hover:bg-red-600">
              Sil
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </PullToRefresh>
  );
}