import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import PolicyDetailModal from '@/components/PolicyDetailModal';

export default function TemplateConsistency() {
  const [templateValidation, setTemplateValidation] = useState(null);
  const [loadingValidation, setLoadingValidation] = useState(true);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [selectedGroupRecords, setSelectedGroupRecords] = useState([]);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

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

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Şablon Tutarlılığı Kontrolü</h1>
          <p className="text-muted-foreground text-sm mt-1">Aynı açıklama farklı şablonlar kullanıyorsa gösterilir</p>
        </div>
        <Button onClick={loadValidation} disabled={loadingValidation} className="gap-2">
          {loadingValidation ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Kontrol Et
        </Button>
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
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-base">{issue.company_name}</CardTitle>
                        <p className="text-xs text-muted-foreground mt-1">{issue.record_count} kayıt etkilenmiş</p>
                      </div>
                      <div className="flex flex-wrap gap-1 justify-end">
                        {issue.templates.map(t => (
                          <span key={t} className="px-2 py-0.5 bg-red-100 text-red-700 rounded font-mono text-[11px] font-semibold">{t}</span>
                        ))}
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
                                 const fullRecords = await Promise.all(
                                   issue.records.map(r => base44.entities.PolicyRecord.filter({ id: r.id }, null, 1))
                                 );
                                 const records = fullRecords.filter(r => r?.length > 0).map(r => r[0]);
                                 if (records.length > 0) {
                                   setSelectedGroupRecords(records);
                                   setShowPolicyModal(true);
                                 }
                               } catch (error) {
                                 toast.error('Kayıtlar açılamadı');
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

      {showPolicyModal && selectedGroupRecords.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 overflow-y-auto">
          <div className="my-4 w-full max-w-6xl">
            <div className="space-y-4 p-4">
              <div className="flex items-center justify-between bg-white rounded-t-lg p-6 border-b">
                <h2 className="text-lg font-semibold">Aynı Şablon Grubu Kayıtları ({selectedGroupRecords.length})</h2>
                <button onClick={() => {
                  setShowPolicyModal(false);
                  setSelectedGroupRecords([]);
                }} className="text-muted-foreground hover:text-foreground">✕</button>
              </div>
              <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
                <div className="space-y-4 px-4">
                  {selectedGroupRecords.map((record, idx) => (
                    <PolicyDetailModal
                      key={record.id}
                      record={record}
                      policyTypes={policyTypes}
                      companies={companies}
                      typeGroups={{}}
                      onClose={() => {
                        setSelectedGroupRecords(prev => prev.filter(r => r.id !== record.id));
                      }}
                      onRefresh={() => loadValidation()}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}