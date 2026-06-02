import { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { FileText, ExternalLink, Loader2, Wand2, BrainCircuit, Check, Copy, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import AiInsightsPanel from '@/components/AiInsightsPanel';
import { useExtractionPolling } from '@/hooks/useExtractionPolling';

export default function PolicyDetailModal({ record: initialRecord, policyTypes, companies = [], typeGroups = {}, globalMainTypes = [], isTemplateMode = false, hideEditableFields = false, onClose, onRefresh }) {
  const entityAPI = isTemplateMode ? base44.entities.PolicyTemplate : base44.entities.PolicyRecord;
  const [record, setRecord] = useState(initialRecord);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(record.ai_prompt || '');
  const [pdfSearchText, setPdfSearchText] = useState('');
  const [pdfSearchKey, setPdfSearchKey] = useState(0);
  const pdfPaneRef = useRef(null);

  const currentRecordId = record?.id;
  const currentRecordFileUrl = record?.template_file_url || record?.file_url;
  const pdfUrl = record?.template_file_url || record?.file_url || '';
  const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  
  const pdfViewerUrl = pdfUrl
    ? (isMobile 
        ? `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(pdfUrl)}`
        : pdfUrl)
    : '';

  const showPdf = Boolean(record?.template_file_url || record?.file_url);

  // Real-time polling for extraction updates
  const { isPolling } = useExtractionPolling(
    entityAPI,
    record?.id,
    record?.extraction_status,
    (updated) => {
      setRecord(updated);
    },
    onRefresh,
    isTemplateMode
  );

  const handleSearchInPdf = (text) => {
    setPdfSearchText(text);
    setPdfSearchKey(prev => prev + 1);
  };

  const handleAutoAnalyze = async () => {
    setIsAnalyzing(true);
    try {
      await entityAPI.update(record.id, { extraction_status: 'processing' });
      if (onRefresh) await onRefresh();

      const res = await base44.functions.invoke('extractPdfData', {
        record_id: currentRecordId,
        file_url: currentRecordFileUrl,
        force_extract: false,
        ai_prompt: aiPrompt.trim() || undefined
      });

      if (res.data?.success) {
        if (onRefresh) await onRefresh();
        const updated = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updated?.[0]) {
          setRecord(updated[0]);
          toast.success('Analiz tamamlandı');
        }
      } else {
        throw new Error(res.data?.error || 'Hata');
      }
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
      await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: e.message });
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveAiPrompt = async () => {
    try {
      await entityAPI.update(record.id, { ai_prompt: aiPrompt.trim() || null });
      toast.success('Not kaydedildi');
    } catch (e) {
      toast.error('Hata: ' + e.message);
    }
  };

  const handleCopyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    toast.success('Kopyalandı');
  };

  const renderFieldValue = (key, value) => {
    if (!value && value !== 0) return '—';
    
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      try {
        const date = new Date(value);
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        return `${day}-${month}-${year}`;
      } catch {
        return value;
      }
    }

    if (typeof value === 'number') {
      return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value);
    }

    return String(value);
  };

  const allFields = Object.entries(record.extracted_data || {}).filter(([k]) => !k.startsWith('_'));

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className={showPdf ? 'max-w-[98vw] w-[98vw] max-h-[98vh] h-[98vh] flex flex-col overflow-hidden p-0' : 'max-w-4xl max-h-[90vh] overflow-y-auto'}>
        <DialogHeader className="px-6 py-4 border-b">
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            <FileText className="w-5 h-5 text-primary" />
            <span>{isTemplateMode ? 'Şablon' : 'Poliçe'} Detayı</span>
            {!isTemplateMode && record?.extraction_status === 'processing' && (
              <Badge variant="secondary" className="bg-blue-100 text-blue-700 gap-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                İşleniyor...
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className={showPdf ? 'flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden' : 'space-y-4 p-6'}>
          {showPdf && (
            <div ref={pdfPaneRef} className="flex-1 min-w-0 flex flex-col overflow-hidden border-r">
              <div className="flex gap-2 p-4 border-b bg-slate-50">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input 
                    value={pdfSearchText} 
                    onChange={(e) => setPdfSearchText(e.target.value)} 
                    placeholder="PDF'de ara..." 
                    className="pl-9 h-9" 
                    onKeyDown={(e) => e.key === 'Enter' && setPdfSearchKey(k => k + 1)} 
                  />
                </div>
                <Button size="sm" onClick={() => setPdfSearchKey(k => k + 1)}>Ara</Button>
                <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline px-3">
                  <ExternalLink className="w-3.5 h-3.5" /> Yeni sekme
                </a>
              </div>
              <iframe key={`pdf-${currentRecordId}-${pdfSearchKey}`} src={pdfViewerUrl} className="w-full h-full" title="PDF" />
            </div>
          )}
          
          <div className={showPdf ? 'w-full lg:w-[550px] overflow-y-auto p-6 space-y-6' : 'space-y-6'}>
            {/* Özet */}
            <div className="space-y-3">
              <h3 className="font-semibold text-base">Özet</h3>
              <div className="grid grid-cols-2 gap-3 text-sm p-4 bg-slate-50 rounded-lg">
                <div><span className="text-muted-foreground">Şirket:</span> <span className="font-medium">{record.company_name || '-'}</span></div>
                <div><span className="text-muted-foreground">Tür:</span> <span className="font-medium">{record.policy_type_name || '-'}</span></div>
                <div><span className="text-muted-foreground">Belge:</span> <span className="font-medium">{record.document_type || '-'}</span></div>
                <div><span className="text-muted-foreground">Zeyil:</span> <span className="font-medium">{record.zeyil_type || '-'}</span></div>
                <div className="col-span-2"><span className="text-muted-foreground">Durum:</span> <Badge variant="outline" className="ml-2">{record.extraction_status}</Badge></div>
              </div>
            </div>

            {/* Çıkarılan Veriler - Tüm Alanlar */}
            <div className="space-y-4">
              <h3 className="font-semibold text-base">Çıkarılan Veriler</h3>
              <div className="space-y-4">
                {allFields.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic">Henüz veri çıkarılmadı</p>
                ) : (
                  allFields.map(([key, value]) => (
                    <div key={key} className="group">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-muted-foreground uppercase">
                          {FIELD_LABEL_TR[key] || key}
                        </label>
                        {value && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => handleCopyToClipboard(String(value))}
                          >
                            <Copy className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                      <div className="p-3 border rounded-lg bg-card hover:bg-muted/30 transition-colors">
                        {renderFieldValue(key, value)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Analiz Butonu */}
            <Button onClick={handleAutoAnalyze} disabled={isAnalyzing} className="w-full">
              {isAnalyzing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Wand2 className="w-4 h-4 mr-2" />}
              {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Analiz Et'}
            </Button>

            {/* AI Insights Panel */}
            <AiInsightsPanel record={record} isTemplateMode={isTemplateMode} onRecordUpdate={setRecord} onSearchInPdf={handleSearchInPdf} />

            {/* YZ Notu */}
            <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-purple-800">
                <BrainCircuit className="w-4 h-4" />
                <h3 className="font-semibold text-sm">YZ İçin Not</h3>
              </div>
              <Textarea value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} placeholder="Özel talimat..." className="min-h-[60px] bg-white text-sm" />
              <Button size="sm" onClick={handleSaveAiPrompt} className="w-full bg-purple-600 hover:bg-purple-700 text-white">
                <Check className="w-3 h-3 mr-1" /> Kaydet
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}