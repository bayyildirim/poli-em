import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertCircle, Loader2, RefreshCw, Sparkles, CheckCircle } from 'lucide-react';
import PolicyDetailModal from '@/components/PolicyDetailModal';

export default function TemplateConsistency() {
  const [templateValidation, setTemplateValidation] = useState(null);
  const [loadingValidation, setLoadingValidation] = useState(true);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [mergeProgress, setMergeProgress] = useState(null);
  const [mergeResult, setMergeResult] = useState(null);
  const [mergeMessage, setMergeMessage] = useState('');

  const { data: policyTypes = [] } = useQuery({
    queryKey: ['policyTypes'],
    queryFn: () => base44.entities.PolicyType.list()
  });

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => base44.entities.Company.list()
  });

  const loadValidation = async () => {
    setLoadingValidation(true);
    try {
      const res = await base44.functions.invoke('validateTemplateUsageByDescription', {});
      setTemplateValidation(res.data);
      toast.success('Şablon tutarlılığı kontrolü tamamlandı');
    } catch (e) {
      toast.error('Kontrol başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setLoadingValidation(false);
    }
  };

  useEffect(() => {
    loadValidation();
  }, []);

  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  const runChunkedMerge = async (functionName, payload = {}) => {
    setMergeProgress(0);
    setMergeResult(null);
    setMergeMessage('Birleştirme güvenli parçalar halinde başlatıldı...');

    let totalMerged = 0;
    let totalUpdated = 0;
    let keepTemplate = null;
    let hasMore = true;
    let retryCount = 0;

    while (hasMore) {
      try {
        const res = await base44.functions.invoke(functionName, { ...payload, max_updates: 15 });
        const data = res.data || {};
        totalMerged += data.merged || data.templates_consolidated || 0;
        totalUpdated += data.updated_records || 0;
        keepTemplate = data.keep_template || keepTemplate;
        hasMore = Boolean(data.has_more);
        retryCount = 0;
        setMergeMessage(`${totalUpdated} kayıt güncellendi${data.remaining_records > 0 ? `, bu grupta işlemlere devam ediliyor` : ''}.`);
        if (hasMore) await wait(3000);
      } catch (e) {
        const message = e?.response?.data?.error || e?.message || '';
        const isRateLimit = message.toLowerCase().includes('rate limit') || e?.response?.status === 429;
        if (!isRateLimit || retryCount >= 8) throw e;
        retryCount += 1;
        const waitSeconds = 10 + retryCount * 5;
        setMergeMessage(`Sistem yoğunluğu nedeniyle ${waitSeconds} sn bekleniyor...`);
        await wait(waitSeconds * 1000);
      }
    }

    const finalResult = {
      success: true,
      merged: totalMerged,
      updated_records: totalUpdated,
      keep_template: keepTemplate
    };

    setMergeProgress(100);
    setMergeResult(finalResult);
    setMergeMessage('Birleştirme tamamlandı. Kontrol yenileniyor...');
    await wait(1500);
    setMergeProgress(null);
    setMergeMessage('');
    await loadValidation();
  };

  const runGlobalMerge = async () => {
    if (!templateValidation?.issues?.length) return;
    
    setMergeProgress(0);
    setMergeResult(null);
    setMergeMessage('Tüm sorunlu gruplar sırayla birleştiriliyor...');

    let totalMerged = 0;
    let totalUpdated = 0;

    for (let i = 0; i < templateValidation.issues.length; i++) {
      const issue = templateValidation.issues[i];
      let hasMore = true;
      let retryCount = 0;
      
      setMergeMessage(`Grup ${i + 1}/${templateValidation.issues.length} işleniyor: ${issue.company_name}...`);
      
      while (hasMore) {
        try {
          const res = await base44.functions.invoke('mergeTemplatesForIssue', { 
            company_id: issue.company_id,
            description: issue.description,
            templates: issue.templates,
            max_updates: 15
          });
          const data = res.data || {};
          totalMerged += data.merged || 0;
          totalUpdated += data.updated_records || 0;
          hasMore = Boolean(data.has_more);
          retryCount = 0;
          
          if (hasMore) await wait(2000);
        } catch (e) {
          const message = e?.response?.data?.error || e?.message || '';
          const isRateLimit = message.toLowerCase().includes('rate limit') || e?.response?.status === 429;
          if (!isRateLimit || retryCount >= 8) {
            console.error('Group merge error:', e);
            break; // Skip to next issue
          }
          retryCount += 1;
          const waitSeconds = 10 + retryCount * 5;
          setMergeMessage(`Sistem yoğun: ${waitSeconds} sn bekleniyor...`);
          await wait(waitSeconds * 1000);
        }
      }
      await wait(1000); // Small pause between groups
    }

    setMergeProgress(100);
    setMergeResult({
      success: true,
      merged: totalMerged,
      updated_records: totalUpdated
    });
    setMergeMessage('Tüm grupların birleştirilmesi tamamlandı. Kontrol yenileniyor...');
    await wait(2000);
    setMergeProgress(null);
    setMergeMessage('');
    await loadValidation();
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Şablon Tutarlılığı Kontrolü</h1>
          <p className="text-muted-foreground text-sm mt-1">Aynı açıklama farklı şablonlar kullanıyorsa gösterilir</p>
        </div>
        <div className="flex gap-2">
          <Button disabled={mergeProgress !== null} onClick={() => {
            runGlobalMerge().catch(e => {
              setMergeProgress(null);
              setMergeMessage('');
              toast.error('Genel birleştirme hatası: ' + (e?.response?.data?.error || e?.message || 'Bilinmeyen hata'));
            });
          }} className="gap-2 border-teal-200 text-teal-700 hover:bg-teal-50 bg-teal-100">
            <Sparkles className="w-4 h-4" />
            Tüm Şablonları Birleştir
          </Button>
          <Button onClick={loadValidation} disabled={loadingValidation} className="gap-2">
            {loadingValidation ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Kontrol Et
          </Button>
        </div>
      </div>

      {loadingValidation && !templateValidation ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : templateValidation ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <Card className="border-0 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground mb-1">Toplam Kayıt</p>
                <p className="text-3xl font-bold">{templateValidation.total_records}</p>
              </CardContent>
            </Card>
            <Card className="border-0 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground mb-1">Sorunlu Grup</p>
                <p className="text-3xl font-bold text-red-600">{templateValidation.issue_count}</p>
              </CardContent>
            </Card>
            <Card className="border-0 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground mb-1">Etkilenen Kayıt</p>
                <p className="text-3xl font-bold">{templateValidation.issues?.reduce((sum, i) => sum + i.record_count, 0) || 0}</p>
              </CardContent>
            </Card>
          </div>

          {templateValidation.issue_count === 0 ? (
            <Card className="border-0 shadow-sm">
              <CardContent className="p-8 text-center">
                <p className="text-green-600 font-medium text-lg">✓ Tüm şablonlar tutarlı</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {templateValidation.issues?.map((issue, idx) => (
                <Card key={idx} className="border-indigo-200 shadow-sm overflow-hidden">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <CardTitle className="text-base">{issue.company_name}</CardTitle>
                        <p className="text-xs text-muted-foreground mt-1">{issue.record_count} kayıt etkilenmiş</p>
                      </div>
                      <div className="flex flex-col gap-2 items-end">
                        <div className="flex flex-wrap gap-1 justify-end">
                          {issue.templates.map(t => (
                            <span key={t} className="px-2 py-0.5 bg-red-100 text-red-700 rounded font-mono text-[11px] font-semibold">{t}</span>
                          ))}
                        </div>
                        <Button
                          size="sm"
                          disabled={mergeProgress !== null}
                          className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs h-7"
                          onClick={() => {
                            if (!window.confirm('Bu açıklamanın tüm varyasyonlarındaki şablonları birleştirecek. Devam?')) return;
                            toast.info('Şablonlar güvenli şekilde parça parça birleştiriliyor...');
                            runChunkedMerge('mergeTemplatesForIssue', {
                              company_id: issue.company_id,
                              description: issue.description,
                              templates: issue.templates
                            }).catch(e => {
                              setMergeProgress(null);
                              setMergeMessage('');
                              toast.error('Birleştirme hatası: ' + (e?.response?.data?.error || e?.message || 'Bilinmeyen hata'));
                            });
                          }}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Birleştir
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="p-3 bg-slate-50 rounded border border-slate-200">
                      <p className="text-xs text-muted-foreground font-semibold mb-1">AÇIKLAMA:</p>
                      <p className="text-sm font-medium text-foreground">{issue.description}</p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-muted-foreground">Etkilenen Kayıtlar:</p>
                      <div className="grid gap-2">
                        {issue.records.map((rec, recIdx) => (
                           <button
                             key={recIdx}
                             type="button"
                             onClick={async () => {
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
                             className="text-left p-2.5 bg-white hover:bg-indigo-50 rounded border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer"
                           >
                             <p className="text-sm font-medium text-foreground">{rec.file_name}</p>
                             <p className="text-xs text-muted-foreground mt-0.5">
                               {rec.branch_name} • <span className="font-mono font-semibold text-red-600">{rec.used_template_number}</span>
                             </p>
                           </button>
                         ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {showPolicyModal && selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={{}}
          onClose={() => {
            setShowPolicyModal(false);
            setSelectedRecord(null);
          }}
          onRefresh={() => loadValidation()}
        />
      )}

      {/* Merge Progress Modal */}
      <Dialog open={mergeProgress !== null} onOpenChange={() => {}}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {mergeProgress === 100 ? <CheckCircle className="w-5 h-5 text-green-600" /> : <Loader2 className="w-5 h-5 animate-spin text-primary" />}
              {mergeProgress === 100 ? 'Birleştirme Tamamlandı' : 'Şablonlar Birleştiriliyor'}
            </DialogTitle>
          </DialogHeader>
          
          {mergeProgress === 100 && mergeResult ? (
            <div className="space-y-4">
              {mergeResult.success ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-emerald-50 rounded-lg">
                      <p className="text-xs text-muted-foreground mb-1">Birleştirilen Şablonlar</p>
                      <p className="text-2xl font-bold text-emerald-600">{mergeResult.merged || 0}</p>
                    </div>
                    <div className="p-3 bg-blue-50 rounded-lg">
                      <p className="text-xs text-muted-foreground mb-1">Güncellenen Kayıtlar</p>
                      <p className="text-2xl font-bold text-blue-600">{mergeResult.updated_records || 0}</p>
                    </div>
                  </div>
                  <div className="p-3 bg-emerald-50 rounded border border-emerald-200">
                    <p className="text-xs text-emerald-700 font-semibold">Korunan Şablon: {mergeResult.keep_template}</p>
                  </div>
                </>
              ) : (
                <div className="p-3 bg-red-50 rounded border border-red-200">
                  <p className="text-sm text-red-700">{mergeResult.error || 'Hata oluştu'}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="py-8 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
              <p className="text-sm text-muted-foreground">{mergeMessage || 'Şablonlar inceleniyor ve birleştiriliyor...'}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}