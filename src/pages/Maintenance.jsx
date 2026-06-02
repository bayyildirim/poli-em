import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { FileText, AlertCircle, Loader2, Trash2, Sparkles, ArrowRight, BadgeEuro, Copy, Download, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DialogFooter } from '@/components/ui/dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';

export default function Maintenance() {
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicates, setDuplicates] = useState(null);
  const [showAiCleanup, setShowAiCleanup] = useState(false);
  const [aiCleanupLoading, setAiCleanupLoading] = useState(false);
  const [aiCleanupPreview, setAiCleanupPreview] = useState(null);
  const [aiCleanupApplying, setAiCleanupApplying] = useState(false);
  const [descriptionStats, setDescriptionStats] = useState(null);
  const [checkingDescriptions, setCheckingDescriptions] = useState(false);
  const [showDiskDuplicates, setShowDiskDuplicates] = useState(false);
  const [diskDuplicates, setDiskDuplicates] = useState(null);
  const [loadingDiskDuplicates, setLoadingDiskDuplicates] = useState(false);
  const [showTemplateValidation, setShowTemplateValidation] = useState(false);
  const [templateValidation, setTemplateValidation] = useState(null);
  const [loadingTemplateValidation, setLoadingTemplateValidation] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [showPendingTemplateFix, setShowPendingTemplateFix] = useState(false);
  const [pendingTemplateFix, setPendingTemplateFix] = useState(null);
  const [loadingPendingTemplateFix, setLoadingPendingTemplateFix] = useState(false);
  const [applyingPendingTemplateFix, setApplyingPendingTemplateFix] = useState(false);
  const [assigningZeyilTypes, setAssigningZeyilTypes] = useState(false);
  const [zeyilProgress, setZeyilProgress] = useState(() => {
    const saved = localStorage.getItem('zeyilProgress');
    return saved ? JSON.parse(saved) : null;
  });

  useEffect(() => {
    if (zeyilProgress) {
      localStorage.setItem('zeyilProgress', JSON.stringify(zeyilProgress));
    }
  }, [zeyilProgress]);

  useEffect(() => {
    const savedProgress = localStorage.getItem('zeyilProgress');
    if (savedProgress && !assigningZeyilTypes && !initialContinueRun) {
      const progress = JSON.parse(savedProgress);
      if (!progress.done && progress._pending_ids?.length > 0) {
        setAssigningZeyilTypes(true);
        continueZeyilAssignment(progress);
      }
    }
  }, []);

  const [initialContinueRun, setInitialContinueRun] = React.useState(false);
  React.useEffect(() => {
    setInitialContinueRun(true);
  }, []);

  const hasActiveProcessing = zeyilProgress && !zeyilProgress.done && zeyilProgress._pending_ids?.length > 0;

  const continueZeyilAssignment = async (progress) => {
    try {
      let data = progress;
      let totalUpdated = progress.updated || 0;

      while (!data.done && data._pending_ids?.length > 0) {
        const res = await base44.functions.invoke('autoAssignZeyilTypesByPremium', {
          batch_size: 100,
          _pending_ids: data._pending_ids,
          _total: data.total || 0
        });
        data = res.data;
        totalUpdated += data.updated || 0;
        const newProgress = {
          total: data.total || 0,
          processed: (progress.processed || 0) + (data.processed || 0),
          updated: totalUpdated,
          _pending_ids: data._pending_ids,
          done: data.done
        };
        setZeyilProgress(newProgress);
        progress = newProgress;
      }

      toast.success(`Tamamlandı! ${totalUpdated} zeyil kaydı güncellendi. ${data.errors || 0} hata.`);
      setZeyilProgress(null);
      localStorage.removeItem('zeyilProgress');
      setAssigningZeyilTypes(false);
    } catch (e) {
      toast.error('Zeyil türü atama hatası: ' + (e?.message || 'Bilinmeyen hata'));
      setZeyilProgress(null);
      localStorage.removeItem('zeyilProgress');
      setAssigningZeyilTypes(false);
    }
  };

  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [] } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords(), staleTime: 0, refetchOnMount: 'always' });

  const handleResetAllExtractions = () => {
    if (!window.confirm('Tüm kayıtların extracted_data alanını silecek ve yeniden işlemeye alacaksınız. Devam etmek istediğinize emin misiniz?')) return;
    toast.info('Sıfırlama işlemi başlatıldı, arka planda devam ediyor...');
    base44.functions.invoke('resetAllExtractions', {}).then(res => {
      toast.success(res.data?.message || 'Sıfırlama tamamlandı');
    }).catch(e => {
      toast.error('Sıfırlama hatası: ' + (e?.message || 'Bilinmeyen hata'));
    });
  };

  const handleFindDuplicates = () => {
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

  const handleFindPendingTemplateFix = async () => {
    setLoadingPendingTemplateFix(true);
    try {
      const res = await base44.functions.invoke('findFixablePendingTemplate', { apply: false });
      setPendingTemplateFix(res.data);
      setShowPendingTemplateFix(true);
    } catch (e) {
      toast.error('Şablon bekleyenler tespiti başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setLoadingPendingTemplateFix(false);
    }
  };

  const handleMoveUndefinedZeyils = () => {
    if (!window.confirm('Zeyil türü, Zeyil Tanımları sayfasında tanımlı listede OLMAYAN tüm zeyil kayıtları "zeyil tanımı bekleyenler" durumuna alınacak. Devam edilsin mi?')) return;
    toast.info('Tarama başlatıldı, arka planda devam ediyor...');
    base44.functions.invoke('movePendingUndefinedZeyilTypes', { dry_run: false }).then(res => {
      if (res.data?.error) { toast.error(res.data.error); return; }
      toast.success(`${res.data?.moved || 0} kayıt bekleyenlere alındı${res.data?.has_more ? ' (devam ediyor, tekrar çalıştırın)' : ''}`);
    }).catch(e => {
      toast.error('Tarama hatası: ' + (e?.message || 'Bilinmeyen hata'));
    });
  };

  const handleMoveMismatchedDocType = () => {
    if (!window.confirm('Belge türü (Poliçe/Zeyil) ile kullandığı şablonun türü UYUŞMAYAN kayıtlar (örn. Zeyil belge → Poliçe şablonu) "şablon bekleyenler" durumuna alınacak. Devam edilsin mi?')) return;
    toast.info('Tarama başlatıldı, arka planda devam ediyor...');
    base44.functions.invoke('moveMismatchedDocTypeTemplates', { dry_run: false }).then(res => {
      if (res.data?.error) { toast.error(res.data.error); return; }
      toast.success(`${res.data?.moved || 0} kayıt bekleyenlere alındı`);
    }).catch(e => {
      toast.error('Tarama hatası: ' + (e?.message || 'Bilinmeyen hata'));
    });
  };

  const handleAssignZeyilTypes = async () => {
    if (!window.confirm('Tüm zeyil kayıtlarının zeyil_type alanı, brüt_prim değerine göre otomatik olarak belirlenecek (artı/eksi/pirimsiz). Devam edilsin mi?')) return;
    setAssigningZeyilTypes(true);
    setZeyilProgress(null);
    toast.info('Zeyil türleri atanıyor...');
    
    try {
      let res = await base44.functions.invoke('autoAssignZeyilTypesByPremium', { batch_size: 100 });
      let data = res.data;
      let totalUpdated = data.updated || 0;
      
      setZeyilProgress({ total: data.total || 0, processed: data.processed || 0, updated: totalUpdated });

      while (!data.done && data._pending_ids?.length > 0) {
        res = await base44.functions.invoke('autoAssignZeyilTypesByPremium', {
          batch_size: 100,
          _pending_ids: data._pending_ids,
          _total: data.total || 0
        });
        data = res.data;
        totalUpdated += data.updated || 0;
        setZeyilProgress(prev => ({
          total: prev?.total || data.total || 0,
          processed: (prev?.processed || 0) + (data.processed || 0),
          updated: totalUpdated
        }));
      }

      toast.success(`Tamamlandı! ${totalUpdated} zeyil kaydı güncellendi. ${data.errors || 0} hata.`);
      setZeyilProgress(null);
      localStorage.removeItem('zeyilProgress');
    } catch (e) {
      toast.error('Zeyil türü atama hatası: ' + (e?.message || 'Bilinmeyen hata'));
      setZeyilProgress(null);
      localStorage.removeItem('zeyilProgress');
    } finally {
      setAssigningZeyilTypes(false);
    }
  };

  const handleApplyPendingTemplateFix = async () => {
    setApplyingPendingTemplateFix(true);
    try {
      const res = await base44.functions.invoke('findFixablePendingTemplate', { apply: true });
      toast.success(`${res.data?.fixable_count || 0} kayıt şablona bağlandı`);
      setShowPendingTemplateFix(false);
      setPendingTemplateFix(null);
    } catch (e) {
      toast.error('Bağlama başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setApplyingPendingTemplateFix(false);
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
      if (duplicates?.duplicates) {
        const updated = duplicates.duplicates
          .map(dup => ({ ...dup, records: dup.records.filter(r => r.id !== recordId) }))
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

  const tools = [
    { key: 'reset', label: 'Tümünü Sıfırla', desc: 'Tüm kayıtların extracted_data alanını siler ve yeniden işleme alır', icon: Trash2, color: 'red', handler: handleResetAllExtractions },
    { key: 'check-desc', label: 'Açıklamaları Kontrol Et', desc: 'Şirket bazında açıklama eksiklerini raporlar', icon: FileText, color: 'blue', handler: handleCheckDescriptions, loading: checkingDescriptions },
    { key: 'fill-rates', label: 'Eksik Kurları Çek', desc: 'TRY dışı para birimleri için güncel kurları çeker', icon: BadgeEuro, color: 'emerald', handler: handleFillMissingRates },
    { key: 'ai-cleanup', label: 'Türleri Temizle', desc: 'AI ile benzer poliçe türlerini tespit edip birleştirir', icon: Sparkles, color: 'purple', handler: handleOpenAiCleanup },
    { key: 'doc-types', label: 'Belge Türlerini Düzelt', desc: 'Poliçe/Zeyil ayrımı eksik kayıtları düzeltir', icon: FileText, color: 'cyan', handler: handleBackfillDocumentTypes },
    { key: 'duplicates', label: 'Çift Kayıtları Bul', desc: 'Aynı dosya adıyla birden fazla kayıt olan kayıtları listeler', icon: AlertCircle, color: 'amber', handler: handleFindDuplicates },
    { key: 'disk-duplicates', label: 'Disk Tekrarlarını Bul', desc: 'Aynı poliçe numarasıyla farklı dosya adlarındaki kayıtları bulur', icon: Copy, color: 'red', handler: handleFindDiskDuplicates, loading: loadingDiskDuplicates },
    { key: 'template-validation', label: 'Şablon Tutarlılığını Kontrol Et', desc: 'Aynı açıklamada farklı şablon kullanan kayıtları tespit eder', icon: AlertCircle, color: 'indigo', handler: handleValidateTemplateUsage, loading: loadingTemplateValidation },
    { key: 'pending-template-fix', label: 'Şablon Bekleyenleri Düzelt', desc: 'pending_template durumundaki kayıtları otomatik olarak şablona bağlar', icon: Wrench, color: 'teal', handler: handleFindPendingTemplateFix, loading: loadingPendingTemplateFix },
    { key: 'move-undefined-zeyils', label: 'Tanımsız Zeyilleri Bekleyenlere Al', desc: 'Zeyil türü tanımlı listede olmayan kayıtları zeyil tanımı bekleyenlere taşır', icon: AlertCircle, color: 'orange', handler: handleMoveUndefinedZeyils },
    { key: 'move-mismatched-doctype', label: 'Yanlış Tür Şablonu Kullananları Bul', desc: 'Belge türü ile kullandığı şablonun türü uyuşmayan (örn. Zeyil → Poliçe şablonu) kayıtları bekleyenlere alır', icon: AlertCircle, color: 'rose', handler: handleMoveMismatchedDocType },
    { key: 'assign-zeyil-types', label: 'Zeyil Türlerini Otomatik Ata', desc: 'Tüm zeyil kayıtlarına brüt_prim değerine göre zeyil_type atar (artı/eksi/pirimsiz)', icon: Sparkles, color: 'violet', handler: handleAssignZeyilTypes, loading: assigningZeyilTypes || !!zeyilProgress },
  ];

  const colorClasses = {
    red: 'border-red-200 text-red-700 hover:bg-red-50',
    blue: 'border-blue-200 text-blue-700 hover:bg-blue-50',
    emerald: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50',
    purple: 'border-purple-200 text-purple-700 hover:bg-purple-50',
    cyan: 'border-cyan-200 text-cyan-700 hover:bg-cyan-50',
    amber: 'border-amber-200 text-amber-700 hover:bg-amber-50',
    indigo: 'border-indigo-200 text-indigo-700 hover:bg-indigo-50',
    teal: 'border-teal-200 text-teal-700 hover:bg-teal-50',
    orange: 'border-orange-200 text-orange-700 hover:bg-orange-50',
    rose: 'border-rose-200 text-rose-700 hover:bg-rose-50',
    violet: 'border-violet-200 text-violet-700 hover:bg-violet-50',
  };

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl md:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2">
          <Wrench className="w-6 h-6 md:w-7 md:h-7 text-primary" />
          Bakım
        </h1>
        <p className="text-muted-foreground text-xs md:text-sm mt-0.5">Veri temizleme ve sistem bakım araçları</p>
      </div>

      <Card className="border-0 shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base md:text-lg font-bold">Bakım Araçları</CardTitle>
            {hasActiveProcessing ? (
              <Badge variant="outline" className="bg-violet-100 text-violet-700 border-violet-200 text-xs">
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                İşlem devam ediyor: {zeyilProgress.processed}/{zeyilProgress.total}
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-slate-100 text-slate-600 border-slate-200 text-xs">
                ✓ İşlem yok
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {tools.map(tool => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.key}
                  onClick={tool.handler}
                  disabled={tool.loading}
                  className={`text-left p-4 border rounded-lg transition-colors ${colorClasses[tool.color]} disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center gap-2 mb-2">
                    {tool.loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Icon className="w-5 h-5" />}
                    <span className="font-semibold text-sm">{tool.label}</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{tool.desc}</p>
                  {tool.key === 'assign-zeyil-types' && zeyilProgress && (
                    <div className="mt-3 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>İşleniyor: {zeyilProgress.processed}/{zeyilProgress.total}</span>
                        <span className="font-semibold text-violet-700">{zeyilProgress.updated} güncellendi</span>
                      </div>
                      <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                        <div 
                          className="bg-violet-600 h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, (zeyilProgress.processed / zeyilProgress.total) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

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
                  {Object.entries(descriptionStats.by_company || {}).map(([company, stats]) => (
                    <div key={company} className="p-3 border border-border rounded-lg">
                      <p className="font-medium text-sm">{company}</p>
                      <div className="flex gap-4 text-xs mt-2">
                        <div><span className="text-muted-foreground">Açıklaması olan: </span><span className="font-semibold text-green-600">{stats.with}</span></div>
                        <div><span className="text-muted-foreground">Olmayan: </span><span className="font-semibold text-orange-600">{stats.without}</span></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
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
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">AI <strong>{aiCleanupPreview.total_groups} grup</strong> benzer poliçe türü tespit etti:</p>
                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                    {aiCleanupPreview.merges.map((merge, i) => (
                      <div key={i} className="p-3 border border-purple-100 rounded-lg bg-purple-50/50">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded">KORUNACAK</span>
                          <span className="text-sm font-semibold">{merge.keep.name}</span>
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

      {/* Şablon Bekleyenleri Düzelt Modali */}
      <Dialog open={showPendingTemplateFix} onOpenChange={setShowPendingTemplateFix}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wrench className="w-5 h-5 text-teal-600" />
              Şablon Bekleyenleri Otomatik Düzelt
            </DialogTitle>
          </DialogHeader>
          {pendingTemplateFix && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 p-3 bg-muted rounded-lg">
                <div>
                  <p className="text-xs text-muted-foreground">Toplam Bekleyen</p>
                  <p className="text-2xl font-bold">{pendingTemplateFix.total_pending_template}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Düzeltilebilir</p>
                  <p className="text-2xl font-bold text-teal-600">{pendingTemplateFix.fixable_count}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Şablon Yok</p>
                  <p className="text-2xl font-bold text-orange-600">{pendingTemplateFix.still_no_match_count}</p>
                </div>
              </div>
              {pendingTemplateFix.fixable_samples?.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-2 font-semibold">Örnek Eşleşmeler:</p>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {pendingTemplateFix.fixable_samples.map((s, i) => (
                      <div key={i} className="p-2 border border-teal-100 bg-teal-50/30 rounded text-xs">
                        <p className="font-medium truncate">{s.file_name}</p>
                        <p className="text-muted-foreground mt-0.5">{s.company} • Şablon: <span className="font-mono font-semibold">{s.template_number}</span> • Benzerlik: {s.similarity}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPendingTemplateFix(false)}>İptal</Button>
            {pendingTemplateFix?.fixable_count > 0 && (
              <Button onClick={handleApplyPendingTemplateFix} disabled={applyingPendingTemplateFix} className="bg-teal-600 hover:bg-teal-700 text-white">
                {applyingPendingTemplateFix ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Wrench className="w-4 h-4 mr-2" />}
                {pendingTemplateFix.fixable_count} Kaydı Şablona Bağla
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
          {templateValidation && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 p-3 bg-muted rounded-lg">
                <div><p className="text-xs text-muted-foreground">Toplam Kayıt</p><p className="text-2xl font-bold">{templateValidation.total_records}</p></div>
                <div><p className="text-xs text-muted-foreground">Sorunlu Grup</p><p className="text-2xl font-bold text-red-600">{templateValidation.issue_count}</p></div>
              </div>
              {templateValidation.issue_count === 0 ? (
                <p className="text-center text-green-600 font-medium py-8">✓ Tüm şablonlar tutarlı görünüyor</p>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {templateValidation.issues?.map((issue, idx) => (
                    <div key={idx} className="border border-indigo-100 rounded-lg p-4 bg-indigo-50/30 space-y-3">
                      <div className="flex items-start justify-between">
                        <div><p className="font-semibold text-sm">{issue.company_name}</p><p className="text-xs text-muted-foreground mt-1">{issue.record_count} kayıt</p></div>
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
                        <p className="text-xs text-muted-foreground mb-2 font-semibold">AÇIKLAMA:</p>
                        <p className="text-sm font-medium text-foreground break-words">{issue.description}</p>
                      </div>
                      <div className="space-y-1 pt-2 border-t border-indigo-100">
                        <p className="text-xs text-muted-foreground font-semibold">Etkilenen Kayıtlar:</p>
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
          )}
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
          {diskDuplicates && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4 p-3 bg-muted rounded-lg">
                <div><p className="text-xs text-muted-foreground">Toplam Tekrarlı Kayıt</p><p className="text-2xl font-bold text-red-600">{diskDuplicates.total_duplicate_records}</p></div>
                <div><p className="text-xs text-muted-foreground">Tekrarlı Grup</p><p className="text-2xl font-bold text-orange-600">{diskDuplicates.duplicate_group_count}</p></div>
                <div><p className="text-xs text-muted-foreground">Veritabanındaki Toplam</p><p className="text-2xl font-bold text-slate-600">{diskDuplicates.total_records}</p></div>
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
                          <p className="text-xs text-muted-foreground mt-0.5">Poliçe: <span className="font-mono">{dup.police_no}</span> | Şablon: <span className="font-mono">{dup.reference_no || '(boş)'}</span></p>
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
                              </div>
                            </div>
                            {rec.id && (
                              <Button size="sm" variant="ghost" className="text-[10px] h-6 px-2 text-primary hover:bg-primary/10 shrink-0"
                                onClick={async () => {
                                  const fullRecord = await base44.entities.PolicyRecord.filter({ id: rec.id }, null, 1);
                                  if (fullRecord?.length > 0) {
                                    setSelectedRecord(fullRecord[0]);
                                    setShowPolicyModal(true);
                                  }
                                }}
                              >Aç</Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Çift Kayıtlar Modali */}
      <Dialog open={showDuplicates} onOpenChange={setShowDuplicates}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Çift Kayıtlar</DialogTitle>
          </DialogHeader>
          {duplicates && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4 p-3 bg-muted rounded-lg">
                <div><p className="text-xs text-muted-foreground">Toplam Kayıt</p><p className="text-2xl font-bold">{duplicates.total_records}</p></div>
                <div><p className="text-xs text-muted-foreground">Çift Dosya</p><p className="text-2xl font-bold text-orange-600">{duplicates.duplicate_files}</p></div>
                <div><p className="text-xs text-muted-foreground">Toplam Çift Kayıt</p><p className="text-2xl font-bold text-red-600">{duplicates.total_duplicate_records}</p></div>
              </div>
              {duplicates.duplicates.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">✓ Çift kayıt bulunamadı</p>
              ) : (
                <div className="space-y-4">
                  {duplicates.duplicates.map((dup) => (
                    <div key={dup.file_name} className="border border-border rounded-lg p-4">
                      <div className="flex items-start justify-between mb-3">
                        <div><p className="font-semibold text-sm">{dup.file_name}</p><p className="text-xs text-muted-foreground mt-1">{dup.count} kayıt</p></div>
                        <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded">Çift</span>
                      </div>
                      <div className="space-y-2">
                        {dup.records.map((rec) => (
                          <div key={rec.id} className="flex items-center justify-between p-2 bg-muted/50 rounded text-xs">
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate">{rec.company_name} - {rec.policy_type_name}</p>
                              <div className="text-muted-foreground text-[11px] mt-0.5">
                                {rec.branch_name} • {rec.extraction_status} • {new Date(rec.created_date).toLocaleDateString('tr-TR')}
                              </div>
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => handleDeleteDuplicate(rec.id)} className="text-red-500 hover:text-red-600 hover:bg-red-50">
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
          )}
        </DialogContent>
      </Dialog>

      {showPolicyModal && selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          companies={companies}
          onClose={() => { setShowPolicyModal(false); setSelectedRecord(null); }}
          onRefresh={() => {
            base44.entities.PolicyRecord.filter({ id: selectedRecord.id }, null, 1).then(records => {
              if (records?.length > 0) setSelectedRecord(records[0]);
            });
          }}
        />
      )}
    </div>
  );
}