import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Building2, TrendingUp, AlertCircle, CheckCircle, Clock, Loader2, ChevronDown, ChevronRight, Eye, EyeOff, Trash2, Sparkles, ArrowRight, BadgeEuro, Copy, Download } from 'lucide-react';
import { DialogFooter } from '@/components/ui/dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import BranchDailyMonthlyTracker from '@/components/dashboard/BranchDailyMonthlyTracker';
import RecentPolicies from '@/components/dashboard/RecentPolicies';
import ProductionSummaryCards from '@/components/dashboard/ProductionSummaryCards';
import DailyProductionCard from '@/components/dashboard/DailyProductionCard';
import DashboardHeroControls from '@/components/dashboard/DashboardHeroControls';
import DashboardHeroStats from '@/components/dashboard/DashboardHeroStats';
import WatcherStatusCard from '@/components/dashboard/WatcherStatusCard';
import NotificationEmailSetting from '@/components/settings/NotificationEmailSetting';
import LLMUsageCard from '@/components/dashboard/LLMUsageCard';
import StatusChangeAnalytics from '@/components/dashboard/StatusChangeAnalytics';
import BilgilendirmeMetniAlert from '@/components/dashboard/BilgilendirmeMetniAlert';
import TeklifBelgesiAlert from '@/components/dashboard/TeklifBelgesiAlert';
import OrphanRecordsAlert from '@/components/dashboard/OrphanRecordsAlert';
import BranchRankBars from '@/components/dashboard/BranchRankBars';
import '@/components/dashboard/showcase.css';
import PullToRefresh from '@/components/mobile/PullToRefresh';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import PolicyReadStatus from '@/components/policies/PolicyReadStatus';
import { useAuth } from '@/lib/AuthContext';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { getPrimTRY, getRecordDateObj } from '@/lib/utils';
import { canSeeTotals } from '@/lib/permissions';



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
  if (tLower.includes('hayat')) return 'Hayat';
  if (tLower.includes('seyahat') || tLower === 's.sağlık' || tLower === 's.saglik' || tLower.startsWith('s.sağlık') || tLower.startsWith('s.saglik')) return 'Seyahat';
  if (tLower.includes('tamamlayıcı') || tLower.includes('sağlık')) return 'Sağlık';
  if (tLower.includes('işyeri')) return 'İşyeri';
  if (tLower.includes('imm') || tLower.includes('ihtiyari mali mesuliyet')) return 'İMM';
  if (tLower.includes('ferdi kaza') || tLower === 'fk') return 'FK';
  if (tLower.includes('nakliyat')) return 'Nakliyat';
  if (
    tLower.includes('mali mesuliyet') ||
    tLower.includes('mesuliyet') ||
    tLower.includes('işletme sorumluluğu') ||
    tLower.includes('sorumluluk')
  ) return 'Sorumluluk';
  return normalizedTypeName || 'Tanımsız';
};

const getLockedBranchForUser = (u) => {
  if (!u || u.role === 'admin') return null;
  const userBranch = u.branch_name || u.data?.branch_name || '';
  const userBranchId = u.branch_id || u.data?.branch_id;
  return userBranch !== 'MERKEZ' && userBranchId ? userBranchId : null;
};

export default function Dashboard() {
  const queryClient = useQueryClient();
  const { user: authUser } = useAuth();
  const initialLockedBranch = getLockedBranchForUser(authUser);
  const [user, setUser] = useState(() => authUser || null);
  const [userLoaded, setUserLoaded] = useState(() => Boolean(authUser));
  const [branchLocked, setBranchLocked] = useState(() => Boolean(initialLockedBranch));
  const [selectedBranch, setSelectedBranch] = useState(() => initialLockedBranch || 'all');
  const [filterYear, setFilterYear] = useState('all');
  const [filterMonth, setFilterMonth] = useState('all');

  const [selectedCompany, setSelectedCompany] = useState('all');
  const [expandedTypes, setExpandedTypes] = useState(true);
  const [hideNumbers, setHideNumbers] = useState(false);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicates, setDuplicates] = useState(null);
  const [loadingDuplicates, setLoadingDuplicates] = useState(false);
  const [showAiCleanup, setShowAiCleanup] = useState(false);
  const [aiCleanupLoading, setAiCleanupLoading] = useState(false);
  const [aiCleanupPreview, setAiCleanupPreview] = useState(null);
  const [aiCleanupApplying, setAiCleanupApplying] = useState(false);
  const [descriptionStats, setDescriptionStats] = useState(null);
  const [checkingDescriptions, setCheckingDescriptions] = useState(false);
  const [fillingRates, setFillingRates] = useState(false);
  const [backfillLoading, setBackfillLoading] = useState(false);
  const [showDiskDuplicates, setShowDiskDuplicates] = useState(false);
  const [diskDuplicates, setDiskDuplicates] = useState(null);
  const [loadingDiskDuplicates, setLoadingDiskDuplicates] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  const mask = (val) => hideNumbers ? '•••••' : val;
  const showTotals = canSeeTotals(user);

  const handleResetAllExtractions = () => {
    if (!window.confirm('Tüm kayıtların extracted_data alanını silecek ve yeniden işlemeye alacaksınız. Devam etmek istediğinize emin misiniz?')) return;
    toast.info('Sıfırlama işlemi başlatıldı, arka planda devam ediyor...');
    base44.functions.invoke('resetAllExtractions', {}).then(res => {
      toast.success(res.data?.message || 'Sıfırlama tamamlandı');
    }).catch(e => {
      toast.error('Sıfırlama hatası: ' + (e?.message || 'Bilinmeyen hata'));
    });
  };


  const handleFindDuplicates = async () => {
    const fileNames = {};
    
    records.forEach(record => {
      const fileName = record.file_name || 'unnamed';
      if (!fileNames[fileName]) fileNames[fileName] = [];
      fileNames[fileName].push(record);
    });

    const duplicates = Object.entries(fileNames)
      .filter(([_, recs]) => recs.length > 1)
      .map(([fileName, recs]) => ({
        file_name: fileName,
        count: recs.length,
        records: recs.map(r => ({
          id: r.id,
          created_date: r.created_date,
          extraction_status: r.extraction_status,
          company_name: r.company_name,
          branch_name: r.branch_name,
          policy_type_name: r.policy_type_name,
          used_template_number: r.used_template_number,
          zeyil_no: r.extracted_data?.zeyil_no
        }))
      }))
      .sort((a, b) => b.count - a.count);

    setDuplicates({
      total_records: records.length,
      duplicate_files: duplicates.length,
      total_duplicate_records: duplicates.reduce((sum, d) => sum + d.count, 0),
      duplicates
    });
    setShowDuplicates(true);
  };

  const handleOpenAiCleanup = async () => {
    setAiCleanupPreview(null);
    setShowAiCleanup(true);
    setAiCleanupLoading(true);
    try {
      // dry_run=true, tüm şirketler (company_id yok)
      const res = await base44.functions.invoke('mergeSimilarPolicyTypes', { dry_run: true });
      setAiCleanupPreview(res.data);
    } catch (e) {
      toast.error('AI analizi başarısız: ' + (e?.message || 'Bilinmeyen hata'));
      setShowAiCleanup(false);
    } finally {
      setAiCleanupLoading(false);
    }
  };

  const handleApplyAiCleanup = () => {
    setAiCleanupApplying(true);
    toast.info('Birleştirme işlemi başlatıldı, arka planda devam ediyor...');
    setShowAiCleanup(false);
    base44.functions.invoke('mergeSimilarPolicyTypes', { dry_run: false }).then(() => {
      toast.success('Benzer poliçe türleri başarıyla birleştirildi!');
    }).catch(e => {
      toast.error('Birleştirme başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    }).finally(() => {
      setAiCleanupApplying(false);
    });
  };

  const handleCheckDescriptions = () => {
    setCheckingDescriptions(true);
    toast.info('Açıklama kontrolü başlatıldı...');
    base44.functions.invoke('checkPolicyDescriptions', {}).then(res => {
      setDescriptionStats(res.data);
    }).catch(e => {
      toast.error('Kontrol başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    }).finally(() => {
      setCheckingDescriptions(false);
    });
  };

  const handleFillMissingRates = () => {
    toast.info('Eksik kurlar çekiliyor, arka planda devam ediyor...');
    base44.functions.invoke('fillMissingExchangeRates', {}).then(res => {
      const summary = res.data || {};
      toast.success(`${summary.updated || 0} poliçeye kur eklendi`);
    }).catch(e => {
      toast.error('Kur çekme hatası: ' + (e?.message || 'Bilinmeyen hata'));
    });
  };

  const handleBackfillDocumentTypes = () => {
    toast.info('Belge türleri düzeltiliyor, arka planda devam ediyor...');
    base44.functions.invoke('backfillPolicyDocumentTypes', {}).then(res => {
      const summary = res.data || {};
      toast.success(`${summary.updated || 0} kayıt güncellendi${typeof summary.remaining === 'number' ? `, ${summary.remaining} kaldı` : ''}`);
    }).catch(e => {
      toast.error('Belge türü güncelleme hatası: ' + (e?.message || 'Bilinmeyen hata'));
    });
  };

  const handleFindDiskDuplicates = async () => {
    setLoadingDiskDuplicates(true);
    try {
      const res = await base44.functions.invoke('detectDiskDuplicatesAdvanced', {});
      setDiskDuplicates(res.data);
      setShowDiskDuplicates(true);
    } catch (e) {
      toast.error('Disk tekrarı tespiti başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setLoadingDiskDuplicates(false);
    }
  };

  const handleExportDiskDuplicates = () => {
    if (!diskDuplicates || !diskDuplicates.duplicates) return;
    
    const rows = [
      ['Sirket', 'Police No', 'Zeyil No', 'Aciklama', 'Sablon No', 'Dosya Adi', 'Klasor', 'Sube', 'Durum', 'Tarih']
    ];

    diskDuplicates.duplicates.forEach(dup => {
      dup.records.forEach(rec => {
        rows.push([
          rec.company_name || dup.records[0]?.company_name || '',
          dup.police_no || '',
          rec.zeyil_no || '',
          rec.description || '',
          rec.used_template_number || dup.reference_no || '',
          rec.file_name || '',
          rec.folder_path || '',
          rec.branch_name || '',
          rec.extraction_status || '',
          new Date(rec.created_date).toLocaleDateString('tr-TR')
        ].map(val => `"${String(val).replace(/"/g, '""')}"`));
      });
    });

    const csvContent = "\uFEFF" + rows.map(e => e.join(";")).join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `disk_tekrarlari_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDeleteDuplicate = async (recordId) => {
    if (!window.confirm('Bu kaydı silmek istediğinize emin misiniz?')) return;
    try {
      await base44.entities.PolicyRecord.delete(recordId);
      toast.success('Kayıt silindi');
      // Duplicates listesinden sil
      if (duplicates?.duplicates) {
        const updated = duplicates.duplicates
          .map(dup => ({
            ...dup,
            records: dup.records.filter(r => r.id !== recordId)
          }))
          .filter(dup => dup.records.length > 0);
        setDuplicates({
          ...duplicates,
          total_duplicate_records: updated.reduce((sum, d) => sum + d.records.length, 0),
          duplicate_files: updated.length,
          duplicates: updated
        });
      }
    } catch (error) {
      toast.error('Silme hatası: ' + (error?.message || 'Bilinmeyen hata'));
    }
  };

  const { data: allBranches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });
  const { data: allRecords = [], isLoading: loadingRecords, isFetching: fetchingRecords, error: recordsError } = useQuery({
    queryKey: ['policyRecords'],
    queryFn: () => loadAllPolicyRecords(),
  });

  // Şube kilidi varsa, tüm hesaplamalar sadece kullanıcının şubesini görür
  const lockedBranchId = branchLocked ? selectedBranch : null;
  const branches = useMemo(
    () => lockedBranchId ? allBranches.filter(b => b.id === lockedBranchId) : allBranches,
    [allBranches, lockedBranchId]
  );
  const records = useMemo(
    () => {
      if (!userLoaded) return [];
      return lockedBranchId ? allRecords.filter(r => r.branch_id === lockedBranchId) : allRecords;
    },
    [allRecords, lockedBranchId, userLoaded]
  );

  // Önbellekte veri varken asla tüm ekranı spinner'a düşürme
  const loading =
    (loadingBranches && allBranches.length === 0) ||
    (loadingCompanies && companies.length === 0) ||
    (loadingRecords && allRecords.length === 0) ||
    !userLoaded;

  // AuthContext'ten hazır gelen kullanıcıyı anında uygula; yalnızca eksikse sunucudan çek
  useEffect(() => {
    if (authUser) {
      setUser(authUser);
      const locked = getLockedBranchForUser(authUser);
      if (locked) {
        setSelectedBranch(locked);
        setChartBranch(locked);
        setBranchLocked(true);
      }
      setUserLoaded(true);
      return;
    }
    let cancelled = false;
    base44.auth.me().then(u => {
      if (cancelled) return;
      if (u) {
        setUser(u);
        const locked = getLockedBranchForUser(u);
        if (locked) {
          setSelectedBranch(locked);
          setChartBranch(locked);
          setBranchLocked(true);
        }
      }
      setUserLoaded(true);
    }).catch(() => { setUserLoaded(true); });
    return () => { cancelled = true; };
  }, [authUser]);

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

  const getDashboardTypeName = useCallback((typeName = '', record = null) => {
    const normalizedTypeName = String(typeName).trim();
    const lowerTypeName = normalizedTypeName.toLocaleLowerCase('tr-TR');
    const descLower = String(record?.extracted_data?.description || '').toLocaleLowerCase('tr-TR');

    // Hayat ve Seyahat Sağlık poliçeleri hiçbir zaman genel Sağlık altında birleşmesin, ayrı gösterilsin
    if (lowerTypeName.includes('hayat') || descLower.includes('hayat sigortası') || descLower.includes('hayat sigortasi')) {
      return 'Hayat';
    }
    if (
      lowerTypeName.includes('seyahat') ||
      lowerTypeName === 's.sağlık' ||
      lowerTypeName === 's.saglik' ||
      lowerTypeName.startsWith('s.sağlık') ||
      lowerTypeName.startsWith('s.saglik') ||
      descLower.includes('seyahat')
    ) {
      return 'Seyahat';
    }

    const matchedGroup = Object.entries(parsedTypeGroups).find(([, typeNames]) =>
      Array.isArray(typeNames) && typeNames.some((name) => String(name).trim().toLocaleLowerCase('tr-TR') === lowerTypeName)
    );

    if (matchedGroup) {
      const groupedMainTypeName = getMainPolicyTypeName(matchedGroup[0]);
      if (CORE_MAIN_TYPES.includes(groupedMainTypeName)) {
        return groupedMainTypeName;
      }
    }

    const mainTypeName = getMainPolicyTypeName(normalizedTypeName);
    return CORE_MAIN_TYPES.includes(mainTypeName) ? mainTypeName : null;
  }, [parsedTypeGroups]);



  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  const getRecordFilterDate = (r) => {
    const data = r.extracted_data || {};
    const tanzimStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'];
    if (tanzimStr) {
      const m = String(tanzimStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return { year: Number(m[1]), month: Number(m[2]) - 1 };
    }
    if (r.created_date) {
      const d = new Date(r.created_date);
      if (!isNaN(d.getTime())) return { year: d.getFullYear(), month: d.getMonth() };
    }
    return null;
  };

  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (selectedBranch !== 'all' && r.branch_id !== selectedBranch) return false;
      if (filterYear !== 'all' || filterMonth !== 'all') {
        const d = getRecordFilterDate(r);
        if (!d) return false;
        if (filterYear !== 'all' && d.year !== Number(filterYear)) return false;
        if (filterMonth !== 'all' && d.month !== Number(filterMonth)) return false;
      }
      return true;
    });
  }, [records, selectedBranch, filterYear, filterMonth]);

  const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

  const getRecordDate = getRecordDateObj;

  const completedRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'completed'), [filteredRecords]);
  const pendingRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status !== 'completed' && r.extraction_status !== 'failed'), [filteredRecords]);
  const failedRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'failed'), [filteredRecords]);
  const duplicateRecordCount = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'duplicate').length, [filteredRecords]);
  const normalRecordCount = filteredRecords.length - duplicateRecordCount;
  
  // Calculate total premium from filtered completed records (TRY equivalent)
  const totalPremium = useMemo(() => {
    return completedRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);
  }, [completedRecords]);

  // Kayıtları şube bazında tek geçişte indeksle (22 şube × 18 bin kayıt taramasını önler)
  const recordsByBranch = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const bid = r.branch_id;
      if (!bid) continue;
      let arr = map.get(bid);
      if (!arr) { arr = []; map.set(bid, arr); }
      arr.push(r);
    }
    return map;
  }, [records]);

  const allStatusTotals = useMemo(() => {
    let completed = 0, pending = 0, failed = 0;
    for (let i = 0; i < records.length; i++) {
      const s = records[i].extraction_status;
      if (s === 'completed') completed++;
      else if (s === 'failed') failed++;
      else if (s === 'pending' || s === 'processing' || s === 'pending_template' || s === 'pending_type') pending++;
    }
    return { completed, pending, failed };
  }, [records]);

  // Branch production stats (always shows all branches)
  const branchStats = useMemo(() => {
    return branches.map(b => {
      const branchRecords = (recordsByBranch.get(b.id) || []).filter(r => r.extraction_status === 'completed');
      return {
        name: b.name,
        count: branchRecords.length,
        prim: branchRecords.reduce((s, r) => s + getPrimTRY(r), 0),
        id: b.id
      };
    }).sort((a, b) => b.prim - a.prim);
  }, [branches, recordsByBranch]);

  // Branch production chart filters
  const [branchChartYear, setBranchChartYear] = useState('all');
  const [branchChartMonth, setBranchChartMonth] = useState(String(new Date().getMonth()));

  // Filtered branch stats for the "Şube Bazlı Üretim" chart
  const filteredBranchStats = useMemo(() => {
    return branches.map(b => {
      const branchRecords = (recordsByBranch.get(b.id) || []).filter(r => {
        if (r.extraction_status !== 'completed') return false;
        if (branchChartYear !== 'all' || branchChartMonth !== 'all') {
          const d = getRecordDate(r);
          if (!d) return false;
          if (branchChartYear !== 'all' && d.getFullYear() !== Number(branchChartYear)) return false;
          if (branchChartMonth !== 'all' && d.getMonth() !== Number(branchChartMonth)) return false;
        }
        return true;
      });
      return {
        name: b.name,
        count: branchRecords.length,
        prim: branchRecords.reduce((s, r) => s + getPrimTRY(r), 0),
        id: b.id
      };
    }).sort((a, b) => b.prim - a.prim);
  }, [branches, recordsByBranch, branchChartYear, branchChartMonth]);

  // Monthly branch production chart data
  const currentYear = new Date().getFullYear();
  const [chartYear, setChartYear] = useState(String(currentYear));
  const [chartBranch, setChartBranch] = useState(() => initialLockedBranch || 'all');
  const [chartMonth, setChartMonth] = useState('all');
  const MONTHS_FULL = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  const availableYears = useMemo(() => {
    const years = new Set();
    records.forEach(r => {
      const d = getRecordDate(r);
      if (d) years.add(d.getFullYear());
    });
    if (years.size === 0) years.add(currentYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [records]);

  // Branches sorted by production for chart ordering (filtered by selected year & month)
  const chartBranches = useMemo(() => {
    const completed = records.filter(r => r.extraction_status === 'completed');
    const filtered = completed.filter(r => {
      const d = getRecordDate(r);
      if (!d) return false;
      if (d.getFullYear() !== Number(chartYear)) return false;
      if (chartMonth !== 'all' && d.getMonth() !== Number(chartMonth)) return false;
      return true;
    });

    const sorted = [...branches]
      .map(b => ({
        ...b,
        totalPrim: filtered.filter(r => r.branch_id === b.id).reduce((s, r) => s + getPrimTRY(r), 0)
      }))
      .sort((a, b) => b.totalPrim - a.totalPrim);

    if (chartBranch === 'all') return sorted;
    return sorted.filter(b => b.id === chartBranch);
  }, [branches, records, chartYear, chartMonth, chartBranch]);

  // Flat data: one row per branch per month, sorted by prim within each month
  const monthlyBranchChartData = useMemo(() => {
    const completed = records.filter(r => r.extraction_status === 'completed');
    const months = chartMonth === 'all'
      ? Array.from({ length: 12 }, (_, m) => m)
      : [Number(chartMonth)];

    const flat = [];
    months.forEach(m => {
      const monthEntries = chartBranches.map((b, idx) => {
        const prim = completed
          .filter(r => {
            if (r.branch_id !== b.id) return false;
            const d = getRecordDate(r);
            return d && d.getFullYear() === Number(chartYear) && d.getMonth() === m;
          })
          .reduce((s, r) => s + getPrimTRY(r), 0);
        return { branch: b.name, branchId: b.id, prim, month: m, colorIdx: idx };
      }).sort((a, b) => b.prim - a.prim);

      monthEntries.forEach((entry, rank) => {
        flat.push({ ...entry, name: MONTHS_TR[m], rank });
      });
    });
    return flat;
  }, [records, chartBranches, chartYear, chartMonth]);

  // Aylık şube üretim grafiği: seçili yıl/ay için şube bazlı prim sıralaması
  const monthlyChartRankData = useMemo(() => {
    const totals = {};
    monthlyBranchChartData.forEach(d => {
      if (chartMonth !== 'all' && d.month !== Number(chartMonth)) return;
      totals[d.branchId] = (totals[d.branchId] || 0) + d.prim;
    });
    return chartBranches
      .map(b => ({ id: b.id, name: b.name, prim: totals[b.id] || 0 }))
      .sort((a, b) => b.prim - a.prim);
  }, [monthlyBranchChartData, chartBranches, chartMonth]);

  // Build color map: branch name -> color (stable based on chartBranches order)
  const branchColorMap = useMemo(() => {
    const map = {};
    chartBranches.forEach((b, idx) => { map[b.name] = COLORS[idx % COLORS.length]; });
    return map;
  }, [chartBranches]);

  const branchTableStats = useMemo(() => {
    return branches.map(b => {
      const branchRecords = recordsByBranch.get(b.id) || [];
      let completedCount = 0, pending = 0, failed = 0, prim = 0;
      for (let i = 0; i < branchRecords.length; i++) {
        const r = branchRecords[i];
        if (r.extraction_status === 'completed') {
          completedCount++;
          prim += getPrimTRY(r);
        } else if (r.extraction_status === 'failed') {
          failed++;
        } else {
          pending++;
        }
      }

      return {
        id: b.id,
        name: b.name,
        total: branchRecords.length,
        completed: completedCount,
        pending,
        failed,
        prim
      };
    }).sort((a, b) => b.prim - a.prim);
  }, [branches, recordsByBranch]);



  // Policy type stats — always grouped by ana poliçe türleri
  const typeStats = useMemo(() => {
    const grouped = {};

    filteredRecords.forEach(r => {
      if (r.extraction_status !== 'completed') return;

      const mainTypeName = getDashboardTypeName(r.policy_type_name, r);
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

  const handlePullRefresh = async () => {
    // Sayfayı yenilemeden arka planda verileri tazele
    await queryClient.invalidateQueries({ queryKey: ['policyRecords'] });
    await queryClient.invalidateQueries({ queryKey: ['branches'] });
    await queryClient.invalidateQueries({ queryKey: ['companies'] });
  };

  return (
    <PullToRefresh onRefresh={handlePullRefresh}>
    <div className="dash-showcase">
      <div className="sv-wrap">
      <DashboardHeroControls
        hideNumbers={hideNumbers}
        onToggleNumbers={() => setHideNumbers(h => !h)}
        branchLocked={branchLocked}
        selectedBranch={selectedBranch}
        onBranchChange={setSelectedBranch}
        branches={branches}
        filterYear={filterYear}
        onYearChange={setFilterYear}
        availableYears={availableYears}
        filterMonth={filterMonth}
        onMonthChange={setFilterMonth}
        months={MONTHS_FULL}
        onReset={() => { setFilterYear('all'); setFilterMonth('all'); if (!branchLocked) setSelectedBranch('all'); }}
      />

      <PolicyReadStatus error={recordsError} isFetching={fetchingRecords} hasRecords={allRecords.length > 0} />

      {showTotals && (
        <DashboardHeroStats
          loading={loading}
          mask={mask}
          formatPrim={formatPrim}
          totalPremium={totalPremium}
          normalCount={normalRecordCount}
          duplicateCount={duplicateRecordCount}
          totalCount={filteredRecords.length}
          completedCount={completedRecords.length}
          pendingCount={pendingRecords.length}
          failedCount={failedRecords.length}
        />
      )}

      {/* Günlük Üretim */}
      {showTotals && (
        <DailyProductionCard
          records={records}
          getPrimTRY={getPrimTRY}
          formatPrim={formatPrim}
          mask={mask}
          loading={loading}
          getMainTypeName={getDashboardTypeName}
        />
      )}

       {/* Açıklamalar Kontrol Modali */}
       <Dialog open={!!descriptionStats} onOpenChange={() => setDescriptionStats(null)}>
         <DialogContent className="max-w-2xl">
           <DialogHeader>
             <DialogTitle>Ana Tür Açıklamaları Kontrol Sonuçları</DialogTitle>
           </DialogHeader>
           {descriptionStats && (
             <div className="space-y-4">
               <div className="grid grid-cols-2 gap-4 p-4 bg-muted rounded-lg">
                 <div>
                   <p className="text-xs text-muted-foreground mb-1">Toplam Kayıt</p>
                   <p className="text-2xl font-bold">{descriptionStats.total}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground mb-1">Açıklaması Olan</p>
                   <p className="text-2xl font-bold text-green-600">{descriptionStats.with_description}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground mb-1">Açıklaması Olmayan</p>
                   <p className="text-2xl font-bold text-orange-600">{descriptionStats.without_description}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground mb-1">Başarı Oranı</p>
                   <p className="text-2xl font-bold text-blue-600">
                     {descriptionStats.total > 0 ? Math.round((descriptionStats.with_description / descriptionStats.total) * 100) : 0}%
                   </p>
                 </div>
               </div>

               <div>
                 <h3 className="font-semibold mb-3">Şirket Bazı Detaylar</h3>
                 <div className="space-y-2 max-h-64 overflow-y-auto">
                   {Object.entries(descriptionStats.by_company).map(([company, stats]) => (
                     <div key={company} className="p-3 border border-border rounded-lg">
                       <p className="font-medium text-sm">{company}</p>
                       <div className="flex gap-4 text-xs mt-2">
                         <div>
                           <span className="text-muted-foreground">Açıklaması olan: </span>
                           <span className="font-semibold text-green-600">{stats.with}</span>
                         </div>
                         <div>
                           <span className="text-muted-foreground">Olmayan: </span>
                           <span className="font-semibold text-orange-600">{stats.without}</span>
                         </div>
                       </div>
                     </div>
                   ))}
                 </div>
               </div>

               {descriptionStats.sample_without && (
                 <div className="p-3 border border-orange-200 bg-orange-50 rounded-lg">
                   <p className="text-sm font-semibold text-orange-700 mb-2">Açıklaması olmayan örnek:</p>
                   <p className="text-sm">{descriptionStats.sample_without.policy_name}</p>
                   <p className="text-xs text-muted-foreground">{descriptionStats.sample_without.company}</p>
                 </div>
               )}
             </div>
           )}
         </DialogContent>
       </Dialog>

       {/* AI Cleanup Modal */}
       <Dialog open={showAiCleanup} onOpenChange={setShowAiCleanup}>
         <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
           <DialogHeader>
             <DialogTitle className="flex items-center gap-2">
               <Sparkles className="w-5 h-5 text-purple-600" />
               AI ile Benzer Ana Türleri Birleştir
             </DialogTitle>
           </DialogHeader>
           {aiCleanupLoading ? (
             <div className="flex flex-col items-center justify-center py-12 gap-3">
               <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
               <p className="text-sm text-muted-foreground">Tüm ana türler analiz ediliyor...</p>
             </div>
           ) : aiCleanupPreview ? (
             <div className="space-y-4">
               {aiCleanupPreview.total_groups === 0 ? (
                 <div className="text-center py-8">
                   <p className="text-green-600 font-medium text-lg">✓ Temizlenecek bir şey yok</p>
                   <p className="text-sm text-muted-foreground mt-1">Tüm poliçe türleri zaten temiz görünüyor.</p>
                 </div>
               ) : (
                 <>
                   <p className="text-sm text-muted-foreground">
                     AI <strong>{aiCleanupPreview.total_groups} grup</strong> benzer poliçe türü tespit etti:
                   </p>
                   <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                     {aiCleanupPreview.merges.map((merge, i) => (
                       <div key={i} className="p-3 border border-purple-100 rounded-lg bg-purple-50/50">
                         <div className="flex items-center gap-2 mb-2">
                           <span className="text-xs font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded">KORUNACAK</span>
                           <span className="text-sm font-semibold">{merge.keep.name}</span>
                           {merge.keep.main_type && <span className="text-xs font-semibold text-yellow-600 bg-yellow-100 px-2 py-0.5 rounded">{merge.keep.main_type}</span>}
                         </div>
                         <div className="space-y-1 ml-2">
                           {merge.remove.map((r, j) => (
                             <div key={j} className="flex items-center gap-2 text-xs text-muted-foreground">
                               <ArrowRight className="w-3 h-3 text-red-400 shrink-0" />
                               <span className="line-through text-red-500">{r.name}</span>
                               <span>→ silinecek, kayıtları aktarılacak</span>
                             </div>
                           ))}
                         </div>
                       </div>
                     ))}
                   </div>
                   <p className="text-xs text-amber-700 bg-muted/40 border border-amber-100 rounded p-2">
                     ⚠️ Bu işlem geri alınamaz. Silinen türlere ait tüm poliçe kayıtları korunan türe aktarılır.
                   </p>
                 </>
               )}
             </div>
           ) : null}
           <DialogFooter>
             <Button variant="outline" onClick={() => setShowAiCleanup(false)}>İptal</Button>
             {aiCleanupPreview?.total_groups > 0 && (
               <Button onClick={handleApplyAiCleanup} disabled={aiCleanupApplying} className="bg-purple-600 hover:bg-purple-700 text-white">
                 {aiCleanupApplying ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Sparkles className="w-4 h-4 mr-2" />}
                 Uygula ve Birleştir
               </Button>
             )}
           </DialogFooter>
         </DialogContent>
       </Dialog>

       {/* Disk Tekrarları Modali */}
       <Dialog open={showDiskDuplicates} onOpenChange={setShowDiskDuplicates}>
         <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
           <DialogHeader>
             <DialogTitle className="flex items-center justify-between pr-8">
               <div className="flex items-center gap-2 text-base md:text-lg">
                 <Copy className="w-5 h-5 text-red-600 shrink-0" />
                 Disk Tekrarları
               </div>
               {diskDuplicates?.duplicates?.length > 0 && (
                 <Button onClick={handleExportDiskDuplicates} variant="outline" size="sm" className="h-8 text-xs border-red-200 text-red-700 hover:bg-red-50">
                   <Download className="w-3.5 h-3.5 mr-1" /> Excel İndir
                 </Button>
               )}
             </DialogTitle>
           </DialogHeader>
           {loadingDiskDuplicates ? (
             <div className="flex flex-col items-center justify-center py-12 gap-3">
               <Loader2 className="w-8 h-8 animate-spin text-red-500" />
               <p className="text-sm text-muted-foreground">Disk tekrarları taranıyor...</p>
             </div>
           ) : diskDuplicates ? (
             <div className="space-y-4">
               <div className="grid grid-cols-3 gap-4 p-3 bg-muted rounded-lg">
                 <div>
                   <p className="text-xs text-muted-foreground">Toplam Tekrarlı Kayıt</p>
                   <p className="text-2xl font-bold text-red-600">{diskDuplicates.total_duplicate_records}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground">Tekrarlı Grup</p>
                   <p className="text-2xl font-bold text-orange-600">{diskDuplicates.duplicate_group_count}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground">Veritabanındaki Toplam</p>
                   <p className="text-2xl font-bold text-slate-600">{diskDuplicates.total_records}</p>
                 </div>
               </div>

               {diskDuplicates.duplicates && diskDuplicates.duplicates.length === 0 ? (
                 <p className="text-center text-muted-foreground py-8">✓ Disk tekrarı bulunamadı</p>
               ) : (
                 <div className="space-y-3 max-h-96 overflow-y-auto">
                   {diskDuplicates.duplicates?.map((dup, idx) => (
                     <div key={idx} className="border border-border rounded-lg p-3 bg-muted/40">
                       <div className="flex items-start justify-between mb-2">
                         <div className="flex-1">
                           <p className="font-semibold text-sm">{dup.records[0]?.company_name}</p>
                           <p className="text-xs text-muted-foreground mt-0.5">
                             Poliçe: <span className="font-mono">{dup.police_no}</span> | 
                             Şablon: <span className="font-mono">{dup.reference_no || '(boş)'}</span>
                           </p>
                         </div>
                         <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded font-semibold">{dup.count} kayıt</span>
                       </div>
                       <div className="space-y-1.5">
                         {dup.records.map((rec, recIdx) => (
                           <div key={recIdx} className="p-2 bg-card rounded text-xs border border-red-100 flex items-start justify-between gap-2">
                             <div className="flex-1 min-w-0">
                               <p className="font-medium truncate" title={rec.file_name}>{rec.file_name}</p>
                               <div className="text-muted-foreground text-[11px] mt-0.5">
                                 {rec.branch_name} • {rec.extraction_status} • {new Date(rec.created_date).toLocaleDateString('tr-TR')}
                                 {rec.used_template_number && <span className="ml-1 font-semibold text-slate-600">• Şablon: {rec.used_template_number}</span>}
                                 {rec.zeyil_no && <span className="ml-1 font-semibold text-slate-600">• Zeyil: {rec.zeyil_no}</span>}
                                 {rec.folder_path && <span className="ml-1 font-mono text-slate-400">• Klasör: {rec.folder_path}</span>}
                               </div>
                               {rec.description && (
                                 <p className="text-slate-600 text-[11px] mt-1 line-clamp-2" title={rec.description}>
                                   <span className="font-semibold text-slate-500">Açıklama:</span> {rec.description}
                                 </p>
                               )}
                             </div>
                             {rec.id && (
                               <Button
                                 size="sm"
                                 variant="ghost"
                                 className="text-[10px] h-6 px-2 text-primary hover:bg-primary/10 shrink-0"
                                 onClick={async () => {
                                   const fullRecord = await base44.entities.PolicyRecord.filter({ id: rec.id }, null, 1);
                                   if (fullRecord?.length > 0) {
                                     setSelectedRecord(fullRecord[0]);
                                     setShowPolicyModal(true);
                                   }
                                 }}
                               >
                                 Aç
                               </Button>
                             )}
                           </div>
                         ))}
                       </div>
                     </div>
                   ))}
                 </div>
               )}
             </div>
           ) : null}
         </DialogContent>
       </Dialog>

       {/* Çift Kayıtlar Modali */}
       <Dialog open={showDuplicates} onOpenChange={setShowDuplicates}>
         <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
           <DialogHeader>
             <DialogTitle>Çift Kayıtlar</DialogTitle>
           </DialogHeader>
           {duplicates ? (
             <div className="space-y-4">
               <div className="grid grid-cols-3 gap-4 p-3 bg-muted rounded-lg">
                 <div>
                   <p className="text-xs text-muted-foreground">Toplam Kayıt</p>
                   <p className="text-2xl font-bold">{duplicates.total_records}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground">Çift Dosya</p>
                   <p className="text-2xl font-bold text-orange-600">{duplicates.duplicate_files}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground">Toplam Çift Kayıt</p>
                   <p className="text-2xl font-bold text-red-600">{duplicates.total_duplicate_records}</p>
                 </div>
               </div>

               {duplicates.duplicates.length === 0 ? (
                 <p className="text-center text-muted-foreground py-8">✓ Çift kayıt bulunamadı</p>
               ) : (
                 <div className="space-y-4">
                   {duplicates.duplicates.map((dup) => (
                     <div key={dup.file_name} className="border border-border rounded-lg p-4">
                       <div className="flex items-start justify-between mb-3">
                         <div>
                           <p className="font-semibold text-sm">{dup.file_name}</p>
                           <p className="text-xs text-muted-foreground mt-1">{dup.count} kayıt</p>
                         </div>
                         <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded">Çift</span>
                       </div>
                       <div className="space-y-2">
                         {dup.records.map((rec, idx) => (
                           <div key={rec.id} className="flex items-center justify-between p-2 bg-muted/50 rounded text-xs">
                             <div className="flex-1 min-w-0">
                               <p className="font-medium truncate" title={rec.company_name + ' - ' + rec.policy_type_name}>{rec.company_name} - {rec.policy_type_name}</p>
                               <div className="text-muted-foreground text-[11px] mt-0.5">
                                 {rec.branch_name} • {rec.extraction_status} • {new Date(rec.created_date).toLocaleDateString('tr-TR')}
                                 {rec.used_template_number && <span className="ml-1 font-semibold text-slate-600">• Şablon: {rec.used_template_number}</span>}
                                 {rec.zeyil_no && <span className="ml-1 font-semibold text-slate-600">• Zeyil: {rec.zeyil_no}</span>}
                                 {rec.folder_path && <span className="ml-1 font-mono text-slate-400">• Klasör: {rec.folder_path}</span>}
                               </div>
                               {rec.description && (
                                 <p className="text-slate-600 text-[11px] mt-1 line-clamp-2" title={rec.description}>
                                   <span className="font-semibold text-slate-500">Açıklama:</span> {rec.description}
                                 </p>
                               )}
                             </div>
                             <Button
                               variant="ghost"
                               size="sm"
                               onClick={() => handleDeleteDuplicate(rec.id)}
                               className="text-red-500 hover:text-red-600 hover:bg-red-50"
                             >
                               <Trash2 className="w-3.5 h-3.5" />
                             </Button>
                           </div>
                         ))}
                       </div>
                     </div>
                   ))}
                 </div>
               )}
             </div>
           ) : (
             <div className="flex items-center justify-center py-12">
               <Loader2 className="w-6 h-6 animate-spin text-primary" />
             </div>
           )}
         </DialogContent>
       </Dialog>


      {/* ACİL: Bilgilendirme Metni olan kayıtlar */}
      <BilgilendirmeMetniAlert
        records={records}
        onView={(r) => { setSelectedRecord(r); setShowPolicyModal(true); }}
      />

      {/* UYARI: Teklif belgesi olarak yüklenen kayıtlar */}
      <TeklifBelgesiAlert
        records={records}
        onView={(r) => { setSelectedRecord(r); setShowPolicyModal(true); }}
      />

      {/* UYARI: Diskte bulunamayan dosyalara ait kayıtlar (tek tıkla silme) */}
      {user?.role === 'admin' && <OrphanRecordsAlert />}


      {/* Yeni Eklenen Poliçeler */}
      {showTotals && (
      <div>
        <RecentPolicies
          records={records}
          formatPrim={formatPrim}
          mask={mask}
          loading={loading}
          getPrimTRY={getPrimTRY}
          getDashboardTypeName={getDashboardTypeName}
        />
      </div>
      )}

      {/* Şube Bazlı Üretim */}
      {showTotals && (
      <div className="sv-card sv-a sv-d5">
        <h2>Şube Bazlı Üretim</h2>
        <div className="sv-sel">
          <Select value={branchChartYear} onValueChange={setBranchChartYear}>
            <SelectTrigger className="sv-pill sv-sel"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Yıllar</SelectItem>
              {availableYears.map(y => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={branchChartMonth} onValueChange={setBranchChartMonth}>
            <SelectTrigger className="sv-pill sv-sel"><SelectValue placeholder="Ay" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Aylar</SelectItem>
              {MONTHS_FULL.map((m, i) => (
                <SelectItem key={i} value={String(i)}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div style={{ marginTop: 18 }}>
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}><Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /></div>
          ) : filteredBranchStats.length === 0 ? (
            <div className="sv-lbl" style={{ padding: '16px 0' }}>Henüz veri yok</div>
          ) : (
            <BranchRankBars items={filteredBranchStats} mask={mask} formatPrim={formatPrim} />
          )}
        </div>
      </div>
      )}


      {/* Günlük / Aylık / Yıllık Üretim Kartları */}
      {showTotals && (
        <ProductionSummaryCards
          records={records}
          getPrimTRY={getPrimTRY}
          formatPrim={formatPrim}
          mask={mask}
          loading={loading}
        />
      )}

      <div className="sv-row2 sv-a sv-d7">
        <div className="sv-card">
          <h2>Aylık Şube Üretim Grafiği</h2>
          <div className="sv-sel">
            <Select value={chartYear} onValueChange={setChartYear}>
              <SelectTrigger className="sv-pill sv-sel"><SelectValue /></SelectTrigger>
              <SelectContent>
                {availableYears.map(y => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={chartMonth} onValueChange={setChartMonth}>
              <SelectTrigger className="sv-pill sv-sel"><SelectValue placeholder="Ay" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Aylar</SelectItem>
                {MONTHS_FULL.map((m, i) => (
                  <SelectItem key={i} value={String(i)}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={chartBranch} onValueChange={setChartBranch}>
              <SelectTrigger className="sv-pill sv-sel"><SelectValue placeholder="Şube" /></SelectTrigger>
              <SelectContent>
                {!branchLocked && <SelectItem value="all">Tüm Şubeler</SelectItem>}
                {branches.map(b => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div style={{ marginTop: 20 }}>
            {loading ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}><Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /></div>
            ) : monthlyChartRankData.length === 0 ? (
              <div className="sv-lbl" style={{ padding: '16px 0' }}>Henüz veri yok</div>
            ) : (
              <BranchRankBars items={monthlyChartRankData} mask={mask} formatPrim={formatPrim} />
            )}
          </div>
        </div>

        <div className="sv-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <h2>{selectedBranch === 'all' ? 'Ana Tür Dağılımı' : `Ana Tür - ${branches.find(b => b.id === selectedBranch)?.name}`}</h2>
            <button type="button" className="sv-pill" style={{ height: 34, padding: '0 12px' }} onClick={() => setExpandedTypes(!expandedTypes)}>
              {expandedTypes ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
          {expandedTypes && (
            <div style={{ marginTop: 20 }}>
              {loading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}><Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /></div>
              ) : typeStats.length === 0 ? (
                <div className="sv-lbl" style={{ padding: '16px 0' }}>Henüz veri yok</div>
              ) : (
                <BranchRankBars items={typeStats} mask={mask} formatPrim={formatPrim} compactName />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Daily & Monthly Branch Tracker */}
      <BranchDailyMonthlyTracker
        branches={branches}
        records={records}
        getPrimTRY={getPrimTRY}
        formatPrim={formatPrim}
        mask={mask}
        loading={loading}
      />

      {/* Şube Detay Tablosu */}
      {showTotals && (
      <div className="sv-card sv-a sv-d7">
        <h2>Şube Detay Tablosu</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="sv-tbl">
            <thead>
              <tr>
                <th>Şube</th>
                <th>Top.</th>
                <th>Ok</th>
                <th>Bek.</th>
                <th>Hata</th>
                <th>Brüt Prim</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '32px 0' }}><Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59', margin: '0 auto' }} /></td></tr>
              ) : branchTableStats.map(branch => (
                <tr key={branch.id}>
                  <td>{branch.name}</td>
                  <td>{mask(branch.total.toLocaleString('tr-TR'))}</td>
                  <td>{mask(branch.completed.toLocaleString('tr-TR'))}</td>
                  <td>{mask(branch.pending.toLocaleString('tr-TR'))}</td>
                  <td>{mask(branch.failed.toLocaleString('tr-TR'))}</td>
                  <td>{mask(formatPrim(branch.prim))}</td>
                </tr>
              ))}
              <tr>
                <td style={{ color: '#FF7A59' }}>Toplam</td>
                <td>{mask(records.length.toLocaleString('tr-TR'))}</td>
                <td>{mask(allStatusTotals.completed.toLocaleString('tr-TR'))}</td>
                <td>{mask(allStatusTotals.pending.toLocaleString('tr-TR'))}</td>
                <td>{mask(allStatusTotals.failed.toLocaleString('tr-TR'))}</td>
                <td>{mask(formatPrim(totalPremium))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {!loading && branchTableStats.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <BranchRankBars items={branchTableStats} mask={mask} formatPrim={formatPrim} showRank />
          </div>
        )}
      </div>
      )}


      <div className="sv-an">
        {/* İşlem Analizi */}
        {showTotals && <StatusChangeAnalytics mask={mask} />}

        {/* LLM Kredi Kullanımı */}
        {user?.role === 'admin' && (
          <LLMUsageCard records={records} loading={loading} mask={mask} />
        )}
      </div>

      {/* Email Bildirim Ayarı */}
      {showTotals && <NotificationEmailSetting />}

      {/* Poliçe Detay Modal */}
      {showPolicyModal && selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={parsedTypeGroups}
          onClose={() => {
            setShowPolicyModal(false);
            setSelectedRecord(null);
          }}
          onRefresh={() => {
            // Refresh policy records on update
            base44.entities.PolicyRecord.filter({ id: selectedRecord.id }, null, 1).then(records => {
              if (records?.length > 0) {
                setSelectedRecord(records[0]);
              }
            });
          }}
        />
      )}

      </div>
    </div>
    </PullToRefresh>
  );
}