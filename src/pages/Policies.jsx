import { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Upload, Search, RefreshCw, FileText, CheckCircle, Clock, AlertCircle, Loader2, Eye, Trash2, ChevronUp, ChevronDown, Settings, X, Plus, StopCircle, Star, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Zap, RotateCcw, Copy, Sparkles } from 'lucide-react';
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
import { loadAllPolicyRecords, refreshPolicyRecord } from '@/lib/loadAllRecords';
import PolicyReadStatus from '@/components/policies/PolicyReadStatus';
import { getPrimTRY, getRecordDateObj } from '@/lib/utils';
import { folderMonth, MONTHS_TR as MONTHS_TR_UPPER } from '@/lib/folderMonth';
import { getRecordMonthKey } from '@/lib/policyMonthSort';
import { getTotalsBranchScopeId } from '@/lib/permissions';
import MobilePolicyCard from '@/components/policies/MobilePolicyCard';
import MobilePolicySearch from '@/components/policies/MobilePolicySearch';
import DuplicateCleanupModal from '@/components/policies/DuplicateCleanupModal';
import DuplicateRecordsPanel from '@/components/policies/DuplicateRecordsPanel';
import PaginationBar from '@/components/policies/PaginationBar';
import PolicyDualRow from '@/components/policies/PolicyDualRow';
import { getPendingDuplicates } from '@/lib/pendingDuplicates';
import BulkDownloadButton from '@/components/policies/BulkDownloadButton';
import ExcelExportButton from '@/components/policies/ExcelExportButton';

import { DEFAULT_COLUMN_GROUPS, DEFAULT_VISIBLE_COLUMNS } from '@/lib/policiesConfig';
import '@/components/policies/compactFilters.css';
import '@/components/policies/mobilePolicyPage.css';
import '@/components/policies/policiesSkin.css';

const STATUS_CONFIG = {
  completed: { label: 'Ok', icon: CheckCircle, color: 'text-green-600 dark:text-green-400', bg: 'bg-green-100 dark:bg-green-500/15' },
  processing: { label: 'İşleniyor', icon: Loader2, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-100 dark:bg-blue-500/15', spin: true },
  pending: { label: 'Bekliyor', icon: Clock, color: 'text-amber-500 dark:text-amber-400', bg: 'bg-amber-100 dark:bg-amber-500/15' },
  pending_type: { label: 'Tür Bek', icon: Clock, color: 'text-purple-500 dark:text-purple-400', bg: 'bg-purple-100 dark:bg-purple-500/15' },
  pending_save: { label: 'Kaydedilecek', icon: Clock, color: 'text-teal-600 dark:text-teal-400', bg: 'bg-teal-100 dark:bg-teal-500/15' },
  incomplete_data: { label: 'Veri Eksik', icon: AlertCircle, color: 'text-orange-600 dark:text-orange-400', bg: 'bg-orange-100 dark:bg-orange-500/15' },
  failed: { label: 'Hatalı', icon: AlertCircle, color: 'text-red-500 dark:text-red-400', bg: 'bg-red-100 dark:bg-red-500/15' },
  duplicate: { label: 'Mükerrer', icon: AlertCircle, color: 'text-slate-500 dark:text-slate-400', bg: 'bg-slate-200 dark:bg-slate-500/20' },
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
  // Bilinen yükleyiciler için statik isim eşlemesi — admin olmayanlar User listesini çekemediğinden
  // (yalnızca admin tüm kullanıcıları görebilir) e-posta yerine isim göstermek için kullanılır.
  const STATIC_NAME_BY_EMAIL = {
    'yagiz@tsy.com.tr': 'Yağız',
    'ahmet@tsy.com.tr': 'Ahmet',
    'erkan@tsy.com.tr': 'Erkan',
    'azra@tsy.com.tr': 'Azra',
  };
  const userNameByEmail = useMemo(() => {
    const map = { ...STATIC_NAME_BY_EMAIL };
    allUsers.forEach(u => { if (u.email) map[u.email.toLowerCase()] = u.full_name || u.email; });
    return map;
  }, [allUsers]);
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list(null, 1000) });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list(null, 1000) });
  const { data: records = [], isLoading: recordsLoading, isFetching: recordsFetching, error: recordsError } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });
  const { data: uploadSetting = [] } = useQuery({
    queryKey: ['userUploadEnabled'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'user_upload_enabled' }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  const [user, setUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const totalsBranchScopeId = getTotalsBranchScopeId(user);
  // Admin her zaman yükleyebilir; kullanıcılar sadece ayar açıksa
  const userUploadEnabled = (uploadSetting?.[0]?.value ?? 'true') !== 'false';
  const canUpload = user?.role === 'admin' || userUploadEnabled;
  // Kullanıcı yüklenene kadar yükleme durumunda kal — yoksa kısa süre tüm şubelerin verileri görünür
  const loading = (recordsLoading && records.length === 0) || !userLoaded;

  // Cache'i güncellemek için yardımcı (optimistic update'ler için)
  const updateRecordsCache = (updater) => {
    queryClient.setQueryData(['policyRecords'], (prev) => Array.isArray(prev) ? updater(prev) : prev);
  };

  // Gerçek zamanlı senkronizasyon Layout içinde tek abonelikle yapılır.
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
      uploader: get('uploader', 'all'),
      dateField: get('dateField', 'tanzim'),
      datePreset: get('datePreset', 'all'),
      newOnly: get('newOnly', ''),
    };
  };
  const initialFilters = getInitialFilters();

  const [search, setSearch] = useState(initialFilters.search);
  const deferredSearch = useDeferredValue(search);
  const [filterBranch, setFilterBranch] = useState(initialFilters.branch);
  const [filterCompany, setFilterCompany] = useState(initialFilters.company);
  const [filterType, setFilterType] = useState(initialFilters.type);
  const [filterStatus, setFilterStatus] = useState(initialFilters.status);
  const [filterYear, setFilterYear] = useState(initialFilters.year);
  const [filterMonth, setFilterMonth] = useState(initialFilters.month);
  const [filterDocumentType, setFilterDocumentType] = useState(initialFilters.documentType);
  const [filterZeyil, setFilterZeyil] = useState(initialFilters.zeyil);
  const [filterAudit, setFilterAudit] = useState(initialFilters.audit);
  const [sortField, setSortField] = useState('row_number');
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
  const [currentPage, setCurrentPage] = useState(() => {
    const saved = Number(localStorage.getItem('policiesCurrentPage'));
    return saved > 0 ? saved : 1;
  });
  const skipFilterPageResetRef = useRef(true);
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
  const [filterUploader, setFilterUploader] = useState(initialFilters.uploader || 'all');
  const [filterDatePreset, setFilterDatePreset] = useState(() => {
    if (initialFilters.datePreset && initialFilters.datePreset !== 'all') return initialFilters.datePreset;
    if (!initialFilters.startDate) return 'all';
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    if (initialFilters.startDate === todayStr && initialFilters.endDate === todayStr) return 'today';
    return 'custom';
  });
  const [filterDateField, setFilterDateField] = useState(initialFilters.dateField || 'tanzim');
  const [filterNewOnly, setFilterNewOnly] = useState(initialFilters.newOnly === '1');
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
            setFilterNewOnly(false);
            setFilterDateField('tanzim');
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
        queryClient.fetchQuery({ queryKey: ['policyRecords'], queryFn: loadAllPolicyRecords, staleTime: 60 * 1000 }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Admin dosya yükleme ayarını değiştirdiğinde açık olan kullanıcı sayfalarını anında güncelle
  useEffect(() => {
    const unsubscribe = base44.entities.AppSettings.subscribe((event) => {
      if (event.data?.key === 'user_upload_enabled' || event.type === 'delete') {
        queryClient.invalidateQueries({ queryKey: ['userUploadEnabled'] });
      }
    });
    return unsubscribe;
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
      await refreshPolicyRecord(record.id).catch(e => toast.error('Kayıt yenilenemedi: ' + e.message));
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
      // Tamamlananlara dokunmadan bütün eksik durumları yeniden işle.
      return ['pending', 'incomplete_data', 'pending_type', 'pending_template', 'pending_save', 'failed'].includes(r.extraction_status);
    });
    if (incompleteRecords.length === 0) {
      toast.info('Yeniden işlenecek eksik kayıt yok');
      return;
    }
    setBulkFilling(true);
    const ids = incompleteRecords.map(r => r.id);
    setProcessingIds(prev => new Set([...prev, ...ids]));
    try {
      await base44.functions.invoke('queuePolicyReruns', { record_ids: ids, force_requeue_pending: true });
      const pendingCount = incompleteRecords.filter(r => r.extraction_status === 'pending').length;
      const incompleteDoneCount = incompleteRecords.length - pendingCount;
      toast.success(`${incompleteRecords.length} kayıt işleniyor (${pendingCount} bekleyen + ${incompleteDoneCount} eksik)...`);
      const maxRounds = Math.min(12, Math.ceil(incompleteRecords.length / 20) + 2);
      for (let round = 0; round < maxRounds; round++) {
        const qRes = await base44.functions.invoke('processPendingQueue', {}).catch(() => null);
        await loadData();
        if (!qRes?.data?.processed) break;
      }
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

    // Seçili kayıt varsa sadece onları yeniden çalıştır; yoksa tüm uygun kayıtları
    const retryableRecords = selectedIds.size > 0
      ? allFilteredAndSorted.filter(r => selectedIds.has(r.id) && !processingIds.has(r.id))
      : getRetryableRecords();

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
    setSelectedIds(new Set());

    try {
      await base44.functions.invoke('queuePolicyReruns', {
        record_ids: retryableIds
      });
      toast.success(`${retryableRecords.length} kayıt kuyruğa alındı, işleniyor...`);
      const maxRounds = Math.min(12, Math.ceil(retryableRecords.length / 20) + 2);
      for (let round = 0; round < maxRounds; round++) {
        const qRes = await base44.functions.invoke('processPendingQueue', {}).catch(() => null);
        await loadData();
        if (!qRes?.data?.processed) break;
      }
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
  const [daskFixLoading, setDaskFixLoading] = useState(false);
  const [daskFixProgress, setDaskFixProgress] = useState(null);

  const handleFixDaskNumbers = async () => {
    if (!window.confirm('Tüm DASK poliçelerinin poliçe numaraları, sigorta şirketinin kendi numarasıyla yeniden çıkarılacak. Bu işlem uzun sürebilir. Başlatılsın mı?')) return;
    setDaskFixLoading(true);
    setDaskFixProgress(null);
    try {
      let res = await base44.functions.invoke('fixDaskPolicyNumbers', { batch_size: 15 });
      let data = res.data;
      let totalUpdated = data.updated || 0;
      const totalCount = (data.updated || 0) + (data.skipped || 0) + (data.remaining || 0);
      setDaskFixProgress({ total: totalCount, remaining: data.remaining || 0, updated: totalUpdated });

      while (!data.done && data._pending_ids?.length > 0) {
        res = await base44.functions.invoke('fixDaskPolicyNumbers', { batch_size: 15, _pending_ids: data._pending_ids });
        data = res.data;
        totalUpdated += data.updated || 0;
        setDaskFixProgress(prev => ({ total: prev?.total || totalCount, remaining: data.remaining || 0, updated: totalUpdated }));
      }

      toast.success(`Tamamlandı! ${totalUpdated} DASK poliçe numarası güncellendi.`);
      setDaskFixProgress(null);
      loadData();
    } catch (e) {
      toast.error('Hata: ' + (e?.message || 'Bilinmeyen hata'));
      setDaskFixProgress(null);
    } finally {
      setDaskFixLoading(false);
    }
  };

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

  const availableZeyilNos = useMemo(() => {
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
  }, [records]);

  // Klasör listesi sadece ay bilgisiyle gösterilir (OCAK, ŞUBAT, ...)
  const availableFolders = useMemo(() => {
    const folders = new Set();
    records.forEach(r => {
      if (r.folder_path) folders.add(folderMonth(r.folder_path, r.file_name));
    });
    return Array.from(folders).sort((a, b) => {
      const ia = MONTHS_TR_UPPER.indexOf(a), ib = MONTHS_TR_UPPER.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b, 'tr');
    });
  }, [records]);

  const availableUploaders = useMemo(() => {
    const emails = new Set();
    records.forEach(r => { if (r.uploaded_by) emails.add(String(r.uploaded_by).toLowerCase()); });
    return Array.from(emails)
      .map(email => ({ email, name: userNameByEmail[email] || email }))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [records, userNameByEmail]);

  const suspiciousZeyilRecords = useMemo(() => findSuspiciousZeyilRecords(records), [records]);
  const suspiciousZeyilIds = useMemo(
    () => new Set(suspiciousZeyilRecords.map(record => record.id)),
    [suspiciousZeyilRecords]
  );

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

  const availableYears = useMemo(() => {
    const years = new Set();
    records.forEach(r => {
      const d = getRecordDate(r);
      if (d) years.add(d.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [records, getRecordDate]);



  const getFileNumberForSort = (fileName) => {
    const m = String(fileName || '').match(/^(\d{3})/);
    return m ? parseInt(m[1], 10) : null;
  };

  const getSortValue = (record, field) => {
    if (field === 'row_number') {
      // Önce KLASÖR ayına göre (en yeni ay üstte), sonra dosya numarasına göre (en son dosya üstte) sırala.
      // Birleşik sayısal anahtar: YYYYMM * 100000 + dosyaNo
      const monthKey = getRecordMonthKey(record);
      const fileNum = getFileNumberForSort(record.file_name) || 0;
      return monthKey * 100000 + fileNum;
    }
    if (field === 'extracted_prim' || field === 'prim') {
      const primVal = getPrimTRY(record);
      return typeof primVal === 'number' ? primVal : 0;
    }
    if (field === 'folder_path') {
      return record.folder_path ? folderMonth(record.folder_path, record.file_name).toLowerCase() : '';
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

  // "No" sıralaması: sisteme eklenme zamanı → ay (klasör) → tanzim tarihi → dosya no
  const getTanzimSortNum = (record) => {
    const data = record.extracted_data || {};
    const s = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10) : 0;
  };
  const rowSortKeyCache = useMemo(() => new Map(), [records]);
  const getRowSortKey = (record) => {
    let key = rowSortKeyCache.get(record.id);
    if (!key) {
      const created = record.created_date ? new Date(record.created_date).getTime() : 0;
      key = [
        isNaN(created) ? 0 : created,
        getRecordMonthKey(record),
        getTanzimSortNum(record),
        getFileNumberForSort(record.file_name) || 0,
      ];
      rowSortKeyCache.set(record.id, key);
    }
    return key;
  };

  // Build a set of matching policy_type_ids AND policy_type_names for the type filter
  const matchingTypeFilter = useMemo(() => {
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
  }, [filterType, typeGroups, policyTypes]);

  // Non-admin/non-MERKEZ kullanıcılar yalnızca izinli şubelerini (kendi + ek şubeler) görebilir
  const allowedBranchIds = useMemo(() => {
    const isAdminOrMerkez = user?.role === 'admin' || (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';
    if (isAdminOrMerkez) return null; // null = sınır yok
    const userBranchId = user?.branch_id || user?.data?.branch_id;
    const extraIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
    return new Set([userBranchId, ...extraIds].filter(Boolean));
  }, [user]);

  const recordsWithoutStatusFilter = useMemo(() => {
    const trimmedSearch = deferredSearch.trim();
    const searchQuery = trimmedSearch ? trimmedSearch.toLocaleLowerCase('tr-TR') : '';
    const todayStr = filterNewOnly ? getTodayStr() : '';

    return records.filter(r => {
      // İzin sınırı: yetkili olmayan kullanıcılar yalnızca izinli şubelerini görür
      if (allowedBranchIds && !allowedBranchIds.has(r.branch_id)) return false;
      // Arama filtresi
      if (searchQuery) {
        const ed = r.extracted_data || {};
        const searchFields = [
          r.file_name, r.branch_name, r.company_name, r.policy_type_name,
          r.folder_path ? folderMonth(r.folder_path, r.file_name) : '',
          r.document_type, r.zeyil_type,
          ed.adi_soyadi, ed.sigortali_adi, ed.ad_soyad,
          ed.police_no, ed.policeno, ed.yenileme_no,
          ed.zeyil_no,
          ed.plaka, ed.arac_plaka,
          ed.description,
          ed.tanzim_tarihi, ed.başlangıç_tarihi, ed.baslangic_tarihi,
        ];
        const match = searchFields.some(f => f && String(f).toLocaleLowerCase('tr-TR').includes(searchQuery));
        if (!match) return false;
      }
      if (filterBranch === '__empty__' && r.branch_id) return false;
      if (filterBranch !== 'all' && filterBranch !== '__empty__' && r.branch_id !== filterBranch) return false;
      if (filterCompany === '__empty__' && r.company_id) return false;
      if (filterCompany !== 'all' && filterCompany !== '__empty__' && r.company_id !== filterCompany) return false;
      if (filterFolder !== 'all') {
        const folderName = r.folder_path ? folderMonth(r.folder_path, r.file_name) : '';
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
      if (filterUploader !== 'all') {
        const up = String(r.uploaded_by || '').toLowerCase();
        if (filterUploader === '__empty__') { if (up) return false; }
        else if (up !== filterUploader.toLowerCase()) return false;
      }
      if (filterAudit === 'suspicious_zeyil' && !suspiciousZeyilIds.has(r.id)) return false;
      // Yıl/Ay filtreleri tanzim tarihine göre çalışır; henüz çıkarılmamışsa (bekleyen kayıtlar)
      // eklenme tarihine düşülür — böylece yeni eklenen "Bekliyor" kayıtlar listeden kaybolmaz
      if (filterYear !== 'all' || filterMonth !== 'all') {
        const data = r.extracted_data || {};
        const tanzimStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
        let tYear = null, tMonth = null;
        const tanzimMatch = String(tanzimStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (tanzimMatch) {
          tYear = parseInt(tanzimMatch[1]);
          tMonth = parseInt(tanzimMatch[2]) - 1;
        } else if (r.created_date) {
          const cd = new Date(r.created_date);
          if (!isNaN(cd.getTime())) { tYear = cd.getFullYear(); tMonth = cd.getMonth(); }
        }
        if (tYear === null) return false;
        if (filterYear !== 'all' && tYear !== Number(filterYear)) return false;
        if (filterMonth !== 'all' && tMonth !== Number(filterMonth)) return false;
      }
      // "Yeni Eklenen": yalnızca bugün (İstanbul saati) eklenen kayıtlar
      if (filterNewOnly) {
        if (!r.created_date) return false;
        const createdDay = new Date(r.created_date).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
        if (createdDay !== todayStr) return false;
      }
      // Tarih aralığı filtresi dateField'e göre çalışır; tanzim tarihi henüz çıkarılmamışsa
      // (bekleyen kayıtlar) eklenme tarihine düşülür — filtreden kaybolmasın
      if (filterStartDate || filterEndDate) {
        let d = null;
        let useIstanbulFormat = filterDateField !== 'tanzim';
        if (filterDateField === 'tanzim') {
          const data = r.extracted_data || {};
          const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
          if (dateStr) { const parsed = new Date(dateStr); if (!isNaN(parsed.getTime())) d = parsed; }
        }
        if (!d) {
          d = r.created_date ? new Date(r.created_date) : null;
          useIstanbulFormat = true;
        }
        if (!d) return false;
        const localDateStr = useIstanbulFormat
          ? d.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' })
          : d.toISOString().split('T')[0];
        if (filterStartDate && localDateStr < filterStartDate) return false;
        if (filterEndDate && localDateStr > filterEndDate) return false;
      }
      return true;
    });
  }, [
    records, allowedBranchIds, deferredSearch, filterBranch, filterCompany, filterFolder,
    matchingTypeFilter, filterDocumentType, filterZeyil, filterZeyilNo, filterDescription,
    filterUploader, filterAudit, suspiciousZeyilIds, filterYear, filterMonth, filterNewOnly,
    filterStartDate, filterEndDate, filterDateField,
  ]);

  const allFilteredAndSorted = useMemo(() => {
    return recordsWithoutStatusFilter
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
        if (sortField === 'row_number') {
          const ka = getRowSortKey(a);
          const kb = getRowSortKey(b);
          for (let i = 0; i < ka.length; i++) {
            if (ka[i] !== kb[i]) {
              const diff = ka[i] - kb[i];
              return sortDir === 'asc' ? diff : -diff;
            }
          }
          return 0;
        }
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
  }, [recordsWithoutStatusFilter, filterStatus, processingIds, policyTypes, visibleColumns, sortField, sortDir, rowSortKeyCache]);

  const totalPages = Math.max(1, Math.ceil(allFilteredAndSorted.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const filteredAndSorted = useMemo(
    () => allFilteredAndSorted.slice(startIndex, endIndex),
    [allFilteredAndSorted, startIndex, endIndex]
  );

  // Dosya adının başındaki numaramızı çıkar (örn: "044-MAKMÜLE...", "055Z-DİLAN..." -> 44, 55)
  const getFileNumber = (fileName) => {
    const m = String(fileName || '').match(/^(\d{3})/);
    return m ? parseInt(m[1], 10) : null;
  };

  // Sıra numarası: dosya adı bizim numaralandırma sistemimize uyuyorsa onu kullan,
  // uymuyorsa şube + tanzim ayı bazlı otomatik sayaç (en eski = 1)
  const branchRowNumberMap = useMemo(() => {
    const map = {};
    const counters = {};
    const getTanzimMonthKey = (rec) => {
      const data = rec.extracted_data || {};
      const tanzimStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
      const m = String(tanzimStr).match(/^(\d{4})-(\d{2})/);
      return m ? `${m[1]}-${m[2]}` : '__notanzim__';
    };
    // TSY merkez (MERKEZ) şubesinde POLİTASİS klasörü DIŞINDAKİ poliçeler:
    // dosya adı numara kuralı uygulanmaz, ayrı sayaçla P1, P2... şeklinde numaralanır
    const isTsyNonPolitasis = (rec) => {
      const branchName = String(rec.branch_name || '').toLocaleUpperCase('tr-TR');
      if (branchName !== 'MERKEZ') return false;
      const folderNorm = String(rec.folder_path || '').replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase();
      return !folderNorm.includes('POLITASIS');
    };
    // Liste created_date azalan; en eski'yi 1 yapmak için sondan başa say
    for (let i = allFilteredAndSorted.length - 1; i >= 0; i--) {
      const rec = allFilteredAndSorted[i];
      const key = `${rec.branch_id || '__none__'}|${getTanzimMonthKey(rec)}`;
      if (isTsyNonPolitasis(rec)) {
        const pKey = `P|${key}`;
        counters[pKey] = (counters[pKey] || 0) + 1;
        map[rec.id] = `P${counters[pKey]}`;
        continue;
      }
      const fileNum = getFileNumber(rec.file_name);
      counters[key] = (counters[key] || 0) + 1;
      // Öncelik dosya adındaki numarada; yoksa otomatik sayaç
      map[rec.id] = fileNum != null ? fileNum : counters[key];
    }
    return map;
  }, [allFilteredAndSorted]);

  // Filtreler değiştiğinde URL ve localStorage güncelle
  useEffect(() => {
    const filterState = {
      search, branch: filterBranch, company: filterCompany, type: filterType,
      status: filterStatus, year: filterYear, month: filterMonth,
      documentType: filterDocumentType, zeyil: filterZeyil, audit: filterAudit,
      startDate: filterStartDate, endDate: filterEndDate, folder: filterFolder,
      zeyilNo: filterZeyilNo, dateField: filterDateField, datePreset: filterDatePreset,
      description: filterDescription, uploader: filterUploader, newOnly: filterNewOnly ? '1' : '',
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
    if (filterUploader !== 'all') params.set('uploader', filterUploader);
    if (filterDateField !== 'created') params.set('dateField', filterDateField);
    if (filterNewOnly) params.set('newOnly', '1');
    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', newUrl);
  }, [search, filterBranch, filterCompany, filterType, filterStatus, filterYear, filterMonth, filterDocumentType, filterZeyil, filterAudit, filterStartDate, filterEndDate, filterFolder, filterZeyilNo, filterDateField, filterDatePreset, filterDescription, filterUploader, filterNewOnly]);

  // Sayfa yenilendiğinde kullanıcı kaldığı sayfada kalsın: ilk çalıştırmada sayfayı sıfırlama
  useEffect(() => {
    if (skipFilterPageResetRef.current) {
      skipFilterPageResetRef.current = false;
      return;
    }
    setCurrentPage(1);
  }, [search, filterBranch, filterCompany, filterType, filterStatus, filterYear, filterMonth, filterDocumentType, filterZeyil, filterAudit, sortField, sortDir, pageSize, filterStartDate, filterEndDate, filterFolder, filterZeyilNo, filterDateField, filterDescription, filterUploader, filterNewOnly]);

  // Mevcut sayfayı hatırla ve kayıt sayısı azaldıysa geçerli aralığa çek
  useEffect(() => {
    try { localStorage.setItem('policiesCurrentPage', String(currentPage)); } catch {}
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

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

  // Prim toplamları: tek geçişte hesapla (ek şubeli kullanıcı yalnızca birincil şubesinin primini görür)
  const { totalsRecords, totalPositivePremium, totalCancelledPremium, totalBrutPremium } = useMemo(() => {
    const scoped = totalsBranchScopeId
      ? allFilteredAndSorted.filter(r => r.branch_id === totalsBranchScopeId)
      : allFilteredAndSorted;
    let pos = 0;
    let neg = 0;
    for (let i = 0; i < scoped.length; i++) {
      const primTRY = getPrimTRY(scoped[i]);
      if (primTRY > 0) pos += primTRY;
      else if (primTRY < 0) neg += Math.abs(primTRY);
    }
    return {
      totalsRecords: scoped,
      totalPositivePremium: pos,
      totalCancelledPremium: neg,
      totalBrutPremium: pos - neg,
    };
  }, [allFilteredAndSorted, totalsBranchScopeId]);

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

  const statusCounts = useMemo(() => {
    const counts = {
      completed: 0,
      pending: 0,
      processing: 0,
      failed: 0,
      pending_type: 0,
      pending_save: 0,
      incomplete_data: 0,
      duplicate: 0,
      incomplete: 0,
    };
    for (let i = 0; i < recordsWithoutStatusFilter.length; i++) {
      const s = recordsWithoutStatusFilter[i].extraction_status;
      if (s in counts) counts[s]++;
      if (s !== 'completed' && s !== 'duplicate') counts.incomplete++;
    }
    return counts;
  }, [recordsWithoutStatusFilter]);

  const pendingDuplicateCount = useMemo(() => getPendingDuplicates(
    allowedBranchIds ? records.filter(r => allowedBranchIds.has(r.branch_id)) : records
  ).length, [records, allowedBranchIds]);

  const pageRetryableCount = useMemo(
    () => getRetryableRecords().length,
    [filteredAndSorted, processingIds, policyTypes, visibleColumns]
  );

  const handlePullRefresh = async () => {
    await loadData();
  };

  return (
    <PullToRefresh onRefresh={handlePullRefresh}>
    <div className="policies-page p-4 md:p-6 space-y-4 max-w-full">
      <div className="policies-page-header flex items-center justify-between">
        <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg md:text-3xl lg:text-4xl font-bold text-foreground">Poliçeler</h1>
              {user && canUpload && (
                <Button
                  size="sm"
                  onClick={() => setShowUpload(v => !v)}
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/30 h-9 md:h-10 px-4 font-semibold"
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
        <div className="policies-page-actions flex gap-2 items-center flex-wrap">
          {selectedIds.size > 0 && (
            <BulkDownloadButton records={allFilteredAndSorted.filter(r => selectedIds.has(r.id))} />
          )}
          <ExcelExportButton
            records={selectedIds.size > 0 ? allFilteredAndSorted.filter(r => selectedIds.has(r.id)) : allFilteredAndSorted}
            rowNumberMap={branchRowNumberMap}
            getPrimTRY={getPrimTRY}
            formatDateTR={formatDateTR}
          />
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
              <Button variant="outline" size="sm" onClick={handleFixDaskNumbers} disabled={daskFixLoading} className="text-xs border-purple-200 text-purple-700 hover:bg-purple-50">
                {daskFixLoading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Zap className="w-4 h-4 mr-1" />}
                DASK No Düzelt
              </Button>
              {daskFixProgress && (
                <span className="text-xs text-purple-600 font-medium">
                  Kalan: {daskFixProgress.remaining} ({daskFixProgress.updated} güncellendi)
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
          {selectedIds.size > 0 && (
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleDeleteSelected}
              disabled={deletingSelected}
              className="gap-1.5 h-8 px-2.5 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deletingSelected ? `Siliniyor (${selectedIds.size})` : `Sil (${selectedIds.size})`}
            </Button>
          )}
        </div>
      </div>

      <MobilePolicySearch
        search={search}
        onSearchChange={setSearch}
        resultCount={allFilteredAndSorted.length}
      />

      <PolicyReadStatus error={recordsError} isFetching={recordsFetching} hasRecords={records.length > 0} />

      {showUpload && user && canUpload && (
        <UploadPanel
          branches={branches}
          companies={companies}
          policyTypes={policyTypes}
          user={user}
          onUploaded={loadData}
        />
      )}

      {pendingDuplicateCount > 0 && (
        <Card className="pol-alert border border-amber-200 dark:border-amber-500/30">
          <CardContent className="p-3 md:p-4 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs md:text-sm font-medium text-foreground">
              {pendingDuplicateCount} olası mükerrer kayıt onayınızı bekliyor.
            </p>
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => navigate('/duplicates')}>
              Mükerrer Kayıtlar sayfasında incele
            </Button>
          </CardContent>
        </Card>
      )}

      {suspiciousZeyilRecords.length > 0 && (
        <Card className="pol-alert border border-amber-200 dark:border-amber-500/30">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-300">Şüpheli Poliçe/Zeyil Kayıtları</h2>
                <p className="text-xs text-amber-700 dark:text-amber-400/80 mt-1">Bu listedekileri tek tek açıp kontrol edebilirsin.</p>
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
                    className="rounded-lg border border-amber-200 dark:border-amber-500/25 bg-card p-3 text-left hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors"
                  >
                    <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">{record.company_name}</div>
                    <div className="mt-1 text-sm font-medium text-foreground">{record.file_name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{record.branch_name} • {record.policy_type_name}</div>
                    <div className="mt-2 text-xs text-muted-foreground">{record.description}</div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Total Premium */}
      <Card className="policy-summary pol-card border-0">
        <CardContent className="p-4">
          <div className="grid grid-cols-2 gap-3 md:flex md:items-center md:justify-between">
            <div className="col-span-2 pb-3 border-b border-border md:col-span-1 md:pb-0 md:border-0">
              <p className="text-muted-foreground text-xs md:text-sm">Toplam Brüt Prim</p>
              <div className="text-2xl md:text-3xl font-bold text-primary mt-0.5 whitespace-nowrap tabular-nums">
                {loading ? <Loader2 className="w-5 h-5 animate-spin text-primary mt-1" /> : `${formatWholeNumber(totalBrutPremium)} TL`}
              </div>
              <p className="text-[11px] md:text-xs text-muted-foreground mt-0.5">Pozitif: {loading ? '-' : `${formatWholeNumber(totalPositivePremium)} TL`}</p>
            </div>
            <div className="min-w-0 md:text-center">
              <p className="text-muted-foreground text-xs md:text-sm">İptal Primleri</p>
              <div className="text-base md:text-3xl font-bold text-red-600 mt-0.5 whitespace-nowrap tabular-nums">
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : `−${formatWholeNumber(totalCancelledPremium)} TL`}
              </div>
            </div>
            <div className="min-w-0 text-right">
              <p className="text-muted-foreground text-xs md:text-sm">Filtrelenen Kayıtlar</p>
              <div className="text-base md:text-2xl font-semibold text-foreground mt-0.5 flex justify-end tabular-nums">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : totalsRecords.length}</div>
              {!loading && (
                <p className="text-[10px] md:text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Normal: {totalsRecords.length} • Mükerrer: {statusCounts.duplicate} • Toplam: {totalsRecords.length + statusCounts.duplicate}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 md:flex md:flex-wrap md:gap-4 mt-3 pt-3 md:mt-4 md:pt-4 border-t border-border">
            {[
              { status: 'completed', label: 'Ok', count: statusCounts.completed, dot: 'bg-emerald-500' },
              { status: 'pending', label: 'Bek', count: statusCounts.pending, dot: 'bg-amber-500' },
              { status: 'processing', label: 'İşl', count: statusCounts.processing, dot: 'bg-blue-500' },
              { status: 'failed', label: 'Hata', count: statusCounts.failed, dot: 'bg-red-500' },
              { status: 'pending_type', label: 'Tür', count: statusCounts.pending_type, dot: 'bg-purple-500' },
              { status: 'pending_save', label: 'Kayıt', count: statusCounts.pending_save, dot: 'bg-teal-500' },
              { status: 'incomplete_data', label: 'Veri Eksik', count: statusCounts.incomplete_data, dot: 'bg-orange-500' },
              { status: 'incomplete', label: 'Eksik', count: statusCounts.incomplete, dot: 'bg-slate-400' },
            ].map((item) => {
              const isActive = filterStatus === item.status;
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => setFilterStatus(isActive ? 'all' : item.status)}
                  className={`pol-status-chip flex items-center justify-center gap-1.5 min-w-0 px-2.5 py-1.5 md:py-1 ${isActive ? 'is-active' : ''}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.dot}`} />
                  <span className="text-[11px] md:text-xs font-semibold tabular-nums">{loading ? '-' : item.count}</span>
                  <span className="text-[11px] md:text-xs font-medium truncate">{item.label}</span>
                </button>
              );
            })}
            {(user?.role === 'admin' || user?.role === 'operator') && statusCounts.incomplete > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleBulkFillIncomplete}
                disabled={bulkFilling}
                className="col-span-4 gap-1.5 text-xs h-8 md:h-7"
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
      <Card className="pol-card border border-border">
        <CardContent className="p-2 md:p-4">
          <div className="policy-compact-filters grid grid-cols-2 gap-1.5 md:flex md:flex-wrap md:gap-3 md:items-end">
            <div className="hidden md:block relative md:col-span-1 md:flex-1 md:min-w-48">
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
            <Button
              variant={filterNewOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterNewOnly(v => !v)}
              className="w-full md:w-auto gap-1 text-xs h-8 md:h-9"
              title="Sadece bugün eklenen kayıtları göster"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Yeni Eklenen
            </Button>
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
                        .slice()
                        .sort((a, b) => {
                          const rank = (name) => {
                            const n = String(name || '').toLocaleUpperCase('tr-TR');
                            if (n === 'MERKEZ') return 0;
                            if (n.startsWith('TSY')) return 1;
                            if (n.includes('ŞUBE')) return 2;
                            return 3;
                          };
                          const ra = rank(a.name), rb = rank(b.name);
                          if (ra !== rb) return ra - rb;
                          return String(a.name || '').localeCompare(String(b.name || ''), 'tr');
                        })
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
              {companies.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')).map(c => (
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
            <Select value={filterUploader} onValueChange={setFilterUploader}>
              <SelectTrigger className="w-full md:w-44 h-8 md:h-9 text-xs md:text-sm">
                <SelectValue placeholder="Ekleyen Kişi" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Ekleyenler</SelectItem>
                <SelectItem value="__empty__">Boş Olanlar</SelectItem>
                {availableUploaders.map(u => <SelectItem key={u.email} value={u.email}>{u.name}</SelectItem>)}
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
                setFilterUploader('all');
                setFilterNewOnly(false);
                setFilterDateField('tanzim');
                setFilterDatePreset('all');
              }}
              className="w-full md:w-auto gap-1 text-xs h-8 md:h-9"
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
                 <SelectItem value="pending_save">Kaydedilecek</SelectItem>
                 <SelectItem value="incomplete_data">Veri Eksik</SelectItem>
                 <SelectItem value="processing">İşleniyor</SelectItem>
                 <SelectItem value="failed">Hatalı</SelectItem>
                 <SelectItem value="duplicate">Mükerrer</SelectItem>
               </SelectContent>
             </Select>
            {(user?.role === 'admin' || user?.role === 'operator') && (() => {
              const retryableCount = selectedIds.size > 0 ? selectedIds.size : pageRetryableCount;
              const usingSelection = selectedIds.size > 0;
              return (
                <>
                  <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBulkRetry}
                  disabled={bulkRetrying || retryableCount === 0}
                  className="col-span-2 w-full md:w-auto h-auto min-h-8 whitespace-normal gap-1.5 text-xs"
                  title={retryableCount === 0 ? 'Yeniden çalıştırılacak kayıt yok' : `${retryableCount} kayıt yeniden çalıştırılacak`}
                >
                  <RefreshCw className={`w-4 h-4 ${bulkRetrying ? 'animate-spin' : ''}`} />
                  {bulkRetrying ? 'Toplu Yeniden Çalıştırılıyor...' : `${usingSelection ? 'Seçilenleri Yeniden Çalıştır' : 'Toplu Yeniden Çalıştır'}${retryableCount > 0 ? ` (${retryableCount})` : ''}`}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleStopAll}
                  disabled={stopping}
                  className="w-full md:w-auto h-8 gap-1.5 text-xs border-destructive/30 text-destructive hover:bg-destructive/10"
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
      <Card className="pol-card border border-border overflow-hidden flex flex-col">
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
        <div className="hidden md:block overflow-x-auto pol-table-wrap">
          <table className="w-full text-[10px] md:text-[11px] lg:text-xs policies-table">
            <thead className="bg-muted backdrop-blur-md border-b-2 border-slate-300 dark:border-white/10 sticky top-0 z-10">
              <tr className="uppercase tracking-wider text-[8px] md:text-[10px] text-slate-600 dark:text-slate-300 font-semibold">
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
                <th className="py-2 px-1 md:px-2 w-10 text-center cursor-pointer hover:text-slate-900" onClick={() => handleSort('row_number')}>
                  <span className="inline-flex items-center gap-0.5">No <SortIcon field="row_number" /></span>
                </th>
                <th className="text-left py-2 px-2 md:px-3 cursor-pointer hover:text-slate-900" onClick={() => handleSort('file_name')}>Dosya / Şube</th>
                <th className="text-left py-2 px-2 md:px-3">Klasör Yolu</th>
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
                    uploaderName={(() => {
                      const m = String(r.file_name || '').match(/^\d{3}([YAEZ])/i);
                      if (m) {
                        const email = { Y: 'yagiz@tsy.com.tr', A: 'ahmet@tsy.com.tr', E: 'erkan@tsy.com.tr', Z: 'azra@tsy.com.tr' }[m[1].toUpperCase()];
                        return email ? (userNameByEmail[email] || email) : '';
                      }
                      const ub = String(r.uploaded_by || '').toLowerCase();
                      if (!ub || ub === 'watcher-agent') return '';
                      // İsim bulunamazsa: admin ham e-postayı görebilir, diğerleri boş görür
                      const mapped = userNameByEmail[ub];
                      const name = mapped || (user?.role === 'admin' ? r.uploaded_by : '');
                      if (String(name).toLocaleLowerCase('tr-TR').includes('selim')) return '';
                      return name;
                    })()}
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
         onRefresh={() => refreshPolicyRecord(selectedRecord.id)}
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