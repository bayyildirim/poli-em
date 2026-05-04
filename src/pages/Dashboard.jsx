import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, Legend } from 'recharts';
import { FileText, Building2, TrendingUp, AlertCircle, CheckCircle, Clock, Loader2, ChevronDown, ChevronRight, Eye, EyeOff, Trash2, Sparkles, ArrowRight, LayoutTemplate, BadgeEuro, Copy, Download } from 'lucide-react';
import { DialogFooter } from '@/components/ui/dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import BranchDailyMonthlyTracker from '@/components/dashboard/BranchDailyMonthlyTracker';
import RecentPolicies from '@/components/dashboard/RecentPolicies';
import ProductionSummaryCards from '@/components/dashboard/ProductionSummaryCards';
import WatcherStatusCard from '@/components/dashboard/WatcherStatusCard';
import NotificationEmailSetting from '@/components/settings/NotificationEmailSetting';
import LLMUsageCard from '@/components/dashboard/LLMUsageCard';
import StatusChangeAnalytics from '@/components/dashboard/StatusChangeAnalytics';
import PullToRefresh from '@/components/mobile/PullToRefresh';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';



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
  const [showTemplateValidation, setShowTemplateValidation] = useState(false);
  const [templateValidation, setTemplateValidation] = useState(null);
  const [loadingTemplateValidation, setLoadingTemplateValidation] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  const mask = (val) => hideNumbers ? '•••••' : val;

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

  const handleValidateTemplateUsage = async () => {
    setLoadingTemplateValidation(true);
    try {
      const res = await base44.functions.invoke('validateTemplateUsageByDescription', {});
      setTemplateValidation(res.data);
      setShowTemplateValidation(true);
    } catch (e) {
      toast.error('Şablon tutarlılığı kontrolü başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setLoadingTemplateValidation(false);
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

  const { data: branches = [], isLoading: loadingBranches } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [], isLoading: loadingCompanies } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });
  const { data: records = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords(), staleTime: 0, refetchOnMount: 'always' });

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
  // If policy is cancelled (iptal), make the premium negative
  const getPrimTRY = (r) => {
    const data = r.extracted_data || {};
    let prim = 0;
    if (typeof data['brüt_prim'] === 'number') prim = data['brüt_prim'];
    else if (typeof data['brüt_prim'] === 'string') prim = parseFloat(String(data['brüt_prim']).replace(/,/g, '.')) || 0;
    const kur = typeof data['kur'] === 'number' && data['kur'] > 0 ? data['kur'] : 1;
    const result = prim * kur;
    const zeyilStatus = String(data['police_zeyil_adi'] || '').toLocaleLowerCase('tr-TR');
    if (zeyilStatus.includes('iptal')) {
      return -Math.abs(result);
    }
    return result;
  };

  const formatPrim = (val) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val) + ' ₺';

  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (selectedBranch !== 'all' && r.branch_id !== selectedBranch) return false;
      return true;
    });
  }, [records, selectedBranch]);

  const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

  const getRecordDate = (r) => {
    const data = r.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  };

  const completedRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'completed'), [filteredRecords]);
  const pendingRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'pending' || r.extraction_status === 'processing'), [filteredRecords]);
  const failedRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'failed'), [filteredRecords]);
  const pendingTemplateRecords = useMemo(() => filteredRecords.filter(r => r.extraction_status === 'pending_template'), [filteredRecords]);
  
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

  // Branch production chart filters
  const [branchChartYear, setBranchChartYear] = useState('all');
  const [branchChartMonth, setBranchChartMonth] = useState('all');

  // Filtered branch stats for the "Şube Bazlı Üretim" chart
  const filteredBranchStats = useMemo(() => {
    return branches.map(b => {
      const branchRecords = records.filter(r => {
        if (r.branch_id !== b.id || r.extraction_status !== 'completed') return false;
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
  }, [branches, records, branchChartYear, branchChartMonth]);

  // Monthly branch production chart data
  const currentYear = new Date().getFullYear();
  const [chartYear, setChartYear] = useState(String(currentYear));
  const [chartBranch, setChartBranch] = useState('all');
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

  // Build color map: branch name -> color (stable based on chartBranches order)
  const branchColorMap = useMemo(() => {
    const map = {};
    chartBranches.forEach((b, idx) => { map[b.name] = COLORS[idx % COLORS.length]; });
    return map;
  }, [chartBranches]);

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

  const handlePullRefresh = async () => {
    // Trigger react-query refetch by invalidating — but simpler: just reload data
    await Promise.all([
      base44.entities.Branch.list(),
      base44.entities.Company.list(),
      base44.entities.PolicyRecord.list('-created_date'),
    ]);
    window.location.reload();
  };

  return (
    <PullToRefresh onRefresh={handlePullRefresh}>
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
         <div>
           <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight">Dashboard</h1>
           <p className="text-muted-foreground text-xs md:text-sm mt-0.5">Şube üretim özeti ve performans analizi</p>
         </div>
         <div className="flex items-center gap-2 flex-wrap">
           <WatcherStatusCard />

           {/* Yönetim butonları sadece masaüstünde görünür, mobilde gizlenir */}
           <div className="hidden md:flex items-center gap-2 flex-wrap">
             <Button variant="outline" size="sm" onClick={handleResetAllExtractions} className="text-xs border-red-200 text-red-700 hover:bg-red-50">
               <Trash2 className="w-4 h-4 mr-1" />
               Tümünü Sıfırla
             </Button>
             <Button variant="outline" size="sm" onClick={handleCheckDescriptions} disabled={checkingDescriptions} className="text-xs border-blue-200 text-blue-700 hover:bg-blue-50">
               {checkingDescriptions ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <FileText className="w-4 h-4 mr-1" />}
               Açıklamaları Kontrol Et
             </Button>
             <Button variant="outline" size="sm" onClick={handleFillMissingRates} className="text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50">
               <BadgeEuro className="w-4 h-4 mr-1" />
               Eksik Kurları Çek
             </Button>
             <Button variant="outline" size="sm" onClick={handleOpenAiCleanup} className="text-xs border-purple-200 text-purple-700 hover:bg-purple-50">
               <Sparkles className="w-4 h-4 mr-1" />
               Türleri Temizle
             </Button>
             <Button variant="outline" size="sm" onClick={handleBackfillDocumentTypes} className="text-xs border-cyan-200 text-cyan-700 hover:bg-cyan-50">
               <FileText className="w-4 h-4 mr-1" />
               Belge Türlerini Düzelt
             </Button>
             <Button variant="outline" size="sm" onClick={handleFindDuplicates} className="text-xs">
               <AlertCircle className="w-4 h-4 mr-1" />
               Çift Kayıtları Bul
             </Button>
             <Button variant="outline" size="sm" onClick={handleFindDiskDuplicates} disabled={loadingDiskDuplicates} className="text-xs border-red-200 text-red-700 hover:bg-red-50">
               {loadingDiskDuplicates ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Copy className="w-4 h-4 mr-1" />}
               Disk Tekrarlarını Bul
             </Button>
             <Button variant="outline" size="sm" onClick={handleValidateTemplateUsage} disabled={loadingTemplateValidation} className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50">
               {loadingTemplateValidation ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <AlertCircle className="w-4 h-4 mr-1" />}
               Şablon Tutarlılığını Kontrol Et
             </Button>

           </div>
           <Button variant="outline" size="icon" className="h-8 w-8 md:h-9 md:w-9" onClick={() => setHideNumbers(h => !h)} title={hideNumbers ? 'Sayıları göster' : 'Sayıları gizle'}>
             {hideNumbers ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
           </Button>
           <Select value={selectedBranch} onValueChange={setSelectedBranch}>
             <SelectTrigger className="w-32 md:w-52 h-8 md:h-9 font-medium text-xs md:text-sm">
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
       </div>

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
                   <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded p-2">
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

       {/* Şablon Tutarlılığı Modali */}
       <Dialog open={showTemplateValidation} onOpenChange={setShowTemplateValidation}>
         <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
           <DialogHeader>
             <DialogTitle className="flex items-center gap-2">
               <AlertCircle className="w-5 h-5 text-indigo-600" />
               Şablon Tutarlılığı Kontrolü
             </DialogTitle>
           </DialogHeader>
           {loadingTemplateValidation ? (
             <div className="flex flex-col items-center justify-center py-12 gap-3">
               <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
               <p className="text-sm text-muted-foreground">Şablon tutarlılığı kontrol ediliyor...</p>
             </div>
           ) : templateValidation ? (
             <div className="space-y-4">
               <div className="grid grid-cols-2 gap-4 p-3 bg-muted rounded-lg">
                 <div>
                   <p className="text-xs text-muted-foreground">Toplam Kayıt</p>
                   <p className="text-2xl font-bold">{templateValidation.total_records}</p>
                 </div>
                 <div>
                   <p className="text-xs text-muted-foreground">Sorunlu Grup</p>
                   <p className="text-2xl font-bold text-red-600">{templateValidation.issue_count}</p>
                 </div>
               </div>

               {templateValidation.issue_count === 0 ? (
                 <p className="text-center text-green-600 font-medium py-8">✓ Tüm şablonlar tutarlı görünüyor</p>
               ) : (
                 <div className="space-y-3 max-h-96 overflow-y-auto">
                   {templateValidation.issues?.map((issue, idx) => (
                     <div key={idx} className="border border-indigo-100 rounded-lg p-4 bg-indigo-50/30 space-y-3">
                       <div className="flex items-start justify-between">
                         <div>
                           <p className="font-semibold text-sm">{issue.company_name}</p>
                           <p className="text-xs text-muted-foreground mt-1">{issue.record_count} kayıt</p>
                         </div>
                         <div className="text-right">
                           <p className="text-xs text-muted-foreground mb-1">Kullanılan şablonlar:</p>
                           <div className="flex flex-wrap gap-1.5 justify-end">
                             {issue.templates.map(t => (
                               <span key={t} className="px-2 py-0.5 bg-red-100 text-red-700 rounded font-mono text-[11px] font-semibold">{t}</span>
                             ))}
                           </div>
                         </div>
                       </div>
                       <div className="p-3 bg-white rounded border border-indigo-100">
                         <p className="text-xs text-muted-foreground mb-2 font-semibold">AÇIKLAMA / TANIMLANAN BÖLGE:</p>
                         <p className="text-sm font-medium text-foreground break-words">{issue.description}</p>
                       </div>
                       <div className="space-y-1 pt-2 border-t border-indigo-100">
                         <p className="text-xs text-muted-foreground font-semibold">Etkilenen Kayıtlar (Farklı Şablonlar):</p>
                         {issue.records.map((rec, recIdx) => (
                           <button
                             key={recIdx}
                             type="button"
                             onClick={async (e) => {
                               e.preventDefault();
                               try {
                                 const fullRecord = await base44.entities.PolicyRecord.filter({ id: rec.id }, null, 1);
                                 if (fullRecord?.length > 0) {
                                   setSelectedRecord(fullRecord[0]);
                                   setShowPolicyModal(true);
                                 }
                               } catch (error) {
                                 console.error('Kayıt açılamadı:', error);
                                 toast.error('Kayıt açılamadı');
                               }
                             }}
                             className="w-full text-left text-xs p-2 bg-white hover:bg-indigo-50 rounded border border-indigo-50 hover:border-indigo-200 transition-colors cursor-pointer"
                           >
                             <p className="font-medium text-foreground">{rec.file_name}</p>
                             <p className="text-muted-foreground">{rec.branch_name} • <span className="font-mono font-semibold">{rec.used_template_number}</span></p>
                           </button>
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
                     <div key={idx} className="border border-border rounded-lg p-3 bg-red-50/30">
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
                           <div key={recIdx} className="p-2 bg-white rounded text-xs border border-red-100 flex items-start justify-between gap-2">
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

      {/* Mobile: Son Eklenen Poliçeler - sadece mobilde en üstte */}
      <div className="md:hidden">
        <RecentPolicies
          formatPrim={formatPrim}
          mask={mask}
          loading={loading}
          getPrimTRY={getPrimTRY}
          getDashboardTypeName={getDashboardTypeName}
        />
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 md:gap-4">
        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-blue-600" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Poliçe</p>
                 <div className="text-xl md:text-3xl font-extrabold text-foreground mt-1 tabular-nums">{loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : mask(filteredRecords.length.toLocaleString('tr-TR'))}</div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-blue-50 flex items-center justify-center">
                <FileText className="w-4 h-4 md:w-5 md:h-5 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary to-indigo-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Toplam Prim</p>
                 <div className="text-base md:text-2xl font-extrabold text-primary mt-1 tabular-nums truncate">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : mask(formatPrim(totalPremium))}
                </div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-primary/10 flex items-center justify-center">
                <TrendingUp className="w-4 h-4 md:w-5 md:h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-green-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tamamlanan</p>
                 <div className="text-xl md:text-3xl font-extrabold text-emerald-600 mt-1 tabular-nums">{loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : mask(completedRecords.length.toLocaleString('tr-TR'))}</div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-emerald-50 flex items-center justify-center">
                <CheckCircle className="w-4 h-4 md:w-5 md:h-5 text-emerald-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-400 to-orange-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Bekleyen</p>
                 <div className="text-xl md:text-3xl font-extrabold text-amber-500 mt-1 tabular-nums">{loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : mask(pendingRecords.length.toLocaleString('tr-TR'))}</div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-amber-50 flex items-center justify-center">
                <Clock className="w-4 h-4 md:w-5 md:h-5 text-amber-500" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-rose-400 to-red-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Hatalı</p>
                 <div className="text-xl md:text-3xl font-extrabold text-red-500 mt-1 tabular-nums">{loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : mask(failedRecords.length.toLocaleString('tr-TR'))}</div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-red-50 flex items-center justify-center">
                <AlertCircle className="w-4 h-4 md:w-5 md:h-5 text-red-500" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm overflow-hidden">
          <CardContent className="p-3 md:p-5 relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-violet-400 to-purple-500" />
            <div className="flex items-start justify-between pt-1">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Şablon</p>
                 <div className="text-xl md:text-3xl font-extrabold text-purple-500 mt-1 tabular-nums">{loading ? <Loader2 className="w-5 h-5 animate-spin mt-1" /> : mask(pendingTemplateRecords.length.toLocaleString('tr-TR'))}</div>
              </div>
              <div className="w-8 h-8 md:w-11 md:h-11 rounded-xl bg-purple-50 flex items-center justify-center">
                <LayoutTemplate className="w-4 h-4 md:w-5 md:h-5 text-purple-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Son Eklenen Poliçeler - desktop */}
      <div className="hidden md:block">
        <RecentPolicies
          formatPrim={formatPrim}
          mask={mask}
          loading={loading}
          getPrimTRY={getPrimTRY}
          getDashboardTypeName={getDashboardTypeName}
        />
      </div>

      {/* Günlük / Aylık / Yıllık Üretim Kartları */}
      <ProductionSummaryCards
        records={records}
        getPrimTRY={getPrimTRY}
        formatPrim={formatPrim}
        mask={mask}
        loading={loading}
      />

      <div className="grid grid-cols-1 gap-4 md:gap-6">
        {/* Branch Production Chart */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2 gap-3">
            <CardTitle className="text-sm md:text-lg font-bold tracking-tight">Şube Bazlı Üretim</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Select value={branchChartYear} onValueChange={setBranchChartYear}>
                <SelectTrigger className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Yıllar</SelectItem>
                  {availableYears.map(y => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={branchChartMonth} onValueChange={setBranchChartMonth}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Ay" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Aylar</SelectItem>
                  {MONTHS_FULL.map((m, i) => (
                    <SelectItem key={i} value={String(i)}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            ) : filteredBranchStats.length === 0 ? (
              <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">Henüz veri yok</div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={filteredBranchStats} margin={{ top: 5, right: 10, left: 5, bottom: 5 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-30} textAnchor="end" height={70} />
                  <YAxis tick={{ fontSize: 11 }} width={70} scale="sqrt" domain={[0, 'auto']} tickFormatter={(v) => {
                    if (hideNumbers) return '•••';
                    if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M ₺';
                    if (v >= 1000) return (v / 1000).toFixed(0) + 'K ₺';
                    return v + ' ₺';
                  }} />
                  <Tooltip formatter={(v) => hideNumbers ? '•••••' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(v) + ' ₺'} />
                  <Bar dataKey="prim" name="Brüt Prim" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {filteredBranchStats.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Monthly Branch Production Chart */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2 gap-3">
            <div className="flex flex-row items-center justify-between">
              <CardTitle className="text-sm md:text-lg font-bold tracking-tight">Aylık Şube Üretim Grafiği</CardTitle>
            </div>
            <div className="flex flex-wrap gap-2">
              <Select value={chartYear} onValueChange={setChartYear}>
                <SelectTrigger className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableYears.map(y => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={chartMonth} onValueChange={setChartMonth}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Ay" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Aylar</SelectItem>
                  {MONTHS_FULL.map((m, i) => (
                    <SelectItem key={i} value={String(i)}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={chartBranch} onValueChange={setChartBranch}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="Şube" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Şubeler</SelectItem>
                  {branches.map(b => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center h-48"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            ) : (() => {
              const isSingleMonth = chartMonth !== 'all';
              const months = isSingleMonth
                ? [Number(chartMonth)]
                : Array.from({ length: 12 }, (_, m) => m);

              if (isSingleMonth) {
                // Single month: each branch is a separate bar on X axis
                const m = Number(chartMonth);
                const singleMonthData = chartBranches
                  .map((b, idx) => {
                    const prim = monthlyBranchChartData
                      .filter(d => d.month === m && d.branchId === b.id)
                      .reduce((s, d) => s + d.prim, 0);
                    return { name: b.name, prim, color: COLORS[idx % COLORS.length] };
                  })
                  .filter(d => d.prim > 0)
                  .sort((a, b) => b.prim - a.prim);

                return (
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={singleMonthData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={60} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => {
                        if (hideNumbers) return '•••';
                        if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M ₺';
                        if (v >= 1000) return (v / 1000).toFixed(0) + 'K ₺';
                        return v + ' ₺';
                      }} />
                      <Tooltip formatter={(v) => hideNumbers ? '•••••' : formatPrim(v)} />
                      <Bar dataKey="prim" name="Brüt Prim" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        {singleMonthData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                );
              }

              // Multiple months: grouped bars per month
              const perMonthData = months.map(m => {
                const entry = { name: MONTHS_TR[m] };
                const monthRows = monthlyBranchChartData
                  .filter(d => d.month === m && d.prim > 0)
                  .sort((a, b) => b.prim - a.prim);
                monthRows.forEach((row, i) => {
                  entry[`b${i}`] = row.prim;
                  entry[`n${i}`] = row.branch;
                  entry[`c${i}`] = branchColorMap[row.branch] || COLORS[i % COLORS.length];
                });
                entry._count = monthRows.length;
                return entry;
              });

              const maxBars = Math.max(...perMonthData.map(d => d._count || 0), 0);

              return (
                <>
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={perMonthData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => {
                        if (hideNumbers) return '•••';
                        if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M ₺';
                        if (v >= 1000) return (v / 1000).toFixed(0) + 'K ₺';
                        return v + ' ₺';
                      }} />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (!active || !payload?.length) return null;
                          const items = payload
                            .filter(p => p.value > 0)
                            .map(p => {
                              const idx = p.dataKey.replace('b', '');
                              return { name: p.payload[`n${idx}`], value: p.value, color: p.payload[`c${idx}`] };
                            })
                            .sort((a, b) => b.value - a.value);
                          return (
                            <div className="bg-white border border-border rounded-lg shadow-lg p-3 text-xs">
                              <p className="font-bold mb-2">{label}</p>
                              {items.map((item, i) => (
                                <div key={i} className="flex items-center gap-2 py-0.5">
                                  <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                                  <span className="font-medium">{item.name}</span>
                                  <span className="ml-auto font-bold">{hideNumbers ? '•••••' : formatPrim(item.value)}</span>
                                </div>
                              ))}
                            </div>
                          );
                        }}
                      />
                      {Array.from({ length: maxBars }, (_, i) => (
                        <Bar key={`b${i}`} dataKey={`b${i}`} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                          {perMonthData.map((entry, j) => (
                            <Cell key={j} fill={entry[`c${i}`] || '#e5e7eb'} />
                          ))}
                        </Bar>
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                  {/* Legend */}
                  <div className="flex flex-wrap gap-3 mt-3 justify-center">
                    {chartBranches.map((b, idx) => (
                      <div key={b.id} className="flex items-center gap-1.5 text-xs">
                        <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                        <span>{b.name}</span>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </CardContent>
        </Card>

        {/* Policy Type Chart */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2 flex items-center justify-between">
            <CardTitle className="text-sm md:text-lg font-bold tracking-tight">
              {selectedBranch === 'all' ? 'Ana Tür Dağılımı' : `Ana Tür - ${branches.find(b => b.id === selectedBranch)?.name}`}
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
                   <BarChart data={typeStats} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                     <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                     <YAxis tick={{ fontSize: 12 }} scale="sqrt" domain={[0, 'auto']} tickFormatter={(v) => hideNumbers ? '•••' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(v) + ' ₺'} />
                     <Tooltip formatter={(v) => hideNumbers ? '•••••' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(v) + ' ₺'} />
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

      {/* Daily & Monthly Branch Tracker */}
      <BranchDailyMonthlyTracker
        branches={branches}
        records={records}
        getPrimTRY={getPrimTRY}
        formatPrim={formatPrim}
        mask={mask}
        loading={loading}
      />

      {/* Branch Summary Table */}
      <Card className="border-0 shadow-sm overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm md:text-lg font-bold tracking-tight">Şube Detay Tablosu</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <div className="overflow-x-auto -mx-0">
            <table className="w-full text-xs md:text-sm">
              <thead>
                <tr className="border-b-2 border-border">
                  <th className="text-left py-2 px-2 md:py-3.5 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">Şube</th>
                  <th className="text-right py-2 px-1.5 md:py-3.5 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">Top.</th>
                  <th className="text-right py-2 px-1.5 md:py-3.5 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">Ok</th>
                  <th className="text-right py-2 px-1.5 md:py-3.5 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">Bek.</th>
                  <th className="text-right py-2 px-1.5 md:py-3.5 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">Hata</th>
                  <th className="text-right py-2 px-2 md:py-3.5 md:px-5 text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Brüt Prim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {loading ? (
                  <tr><td colSpan={6} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></td></tr>
                ) : branchTableStats.map((branch, idx) => (
                  <tr key={branch.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-2 px-2 md:py-3.5 md:px-5 font-semibold truncate max-w-[80px] md:max-w-none">{branch.name}</td>
                    <td className="py-2 px-1.5 md:py-3.5 md:px-5 text-right font-bold tabular-nums">{mask(branch.total.toLocaleString('tr-TR'))}</td>
                    <td className="py-2 px-1.5 md:py-3.5 md:px-5 text-right tabular-nums"><span className="inline-flex items-center gap-1 text-emerald-600 font-semibold"><span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-emerald-500" />{mask(branch.completed.toLocaleString('tr-TR'))}</span></td>
                    <td className="py-2 px-1.5 md:py-3.5 md:px-5 text-right tabular-nums"><span className="inline-flex items-center gap-1 text-amber-500 font-semibold"><span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-amber-400" />{mask(branch.pending.toLocaleString('tr-TR'))}</span></td>
                    <td className="py-2 px-1.5 md:py-3.5 md:px-5 text-right tabular-nums"><span className="inline-flex items-center gap-1 text-red-500 font-semibold"><span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-red-500" />{mask(branch.failed.toLocaleString('tr-TR'))}</span></td>
                    <td className="py-2 px-2 md:py-3.5 md:px-5 text-right font-bold tabular-nums text-primary whitespace-nowrap">{mask(formatPrim(branch.prim))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/30">
                  <td className="py-2.5 px-2 md:py-4 md:px-5 font-extrabold text-[11px] md:text-sm">Toplam</td>
                  <td className="py-2.5 px-1.5 md:py-4 md:px-5 text-right font-extrabold tabular-nums">{mask(records.length.toLocaleString('tr-TR'))}</td>
                  <td className="py-2.5 px-1.5 md:py-4 md:px-5 text-right font-extrabold tabular-nums text-emerald-600">{mask(records.filter(r => r.extraction_status === 'completed').length.toLocaleString('tr-TR'))}</td>
                  <td className="py-2.5 px-1.5 md:py-4 md:px-5 text-right font-extrabold tabular-nums text-amber-500">{mask(records.filter(r => ['pending','processing'].includes(r.extraction_status)).length.toLocaleString('tr-TR'))}</td>
                  <td className="py-2.5 px-1.5 md:py-4 md:px-5 text-right font-extrabold tabular-nums text-red-500">{mask(records.filter(r => r.extraction_status === 'failed').length.toLocaleString('tr-TR'))}</td>
                  <td className="py-2.5 px-2 md:py-4 md:px-5 text-right font-extrabold tabular-nums text-primary whitespace-nowrap">{mask(formatPrim(totalPremium))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>


      {/* İşlem Analizi */}
      <StatusChangeAnalytics mask={mask} />

      {/* LLM Kredi Kullanımı */}
      <LLMUsageCard records={records} loading={loading} mask={mask} />

      {/* Email Bildirim Ayarı */}
      <NotificationEmailSetting />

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
    </PullToRefresh>
  );
}