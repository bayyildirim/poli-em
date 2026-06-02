import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { FileText, ExternalLink, Pencil, Check, X, AlertCircle, Loader2, RefreshCw, Wand2, Star, BrainCircuit, Shield, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';
import AiInsightsPanel from '@/components/AiInsightsPanel';
import { useExtractionPolling } from '@/hooks/useExtractionPolling';
import { 
  ZEYIL_CATEGORIES, 
  ZEYIL_OPTIONS, 
  HIGHLIGHT_KEYS, 
  DUPLICATE_GROUPS, 
  STANDARD_EXTRACTION_FIELDS,
  FIELD_LABELS,
  POLICE_NO_VARIANTS,
  TEMPLATE_HIDDEN_KEYS,
  FIELD_COLORS
} from '@/lib/policyModalConstants';

export default function PolicyDetailModal({ record: initialRecord, policyTypes, companies = [], typeGroups = {}, globalMainTypes = [], isTemplateMode = false, hideEditableFields = false, onClose, onRefresh }) {
  const entityAPI = isTemplateMode ? base44.entities.PolicyTemplate : base44.entities.PolicyRecord;
  const [record, setRecord] = useState(initialRecord);
  const [isUpdatingType, setIsUpdatingType] = useState(false);
  const [editingZeyil, setEditingZeyil] = useState(false);
  const [zeyilValue, setZeyilValue] = useState(record.zeyil_type || '');
  const [savingZeyil, setSavingZeyil] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(record.ai_prompt || '');
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [showNewTypeForm, setShowNewTypeForm] = useState(!initialRecord.policy_type_id);
  const [selectedTypeName, setSelectedTypeName] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [isCreatingType, setIsCreatingType] = useState(false);

  const defaultTypeNames = ['Trafik Sigortası', 'Kasko Poliçesi', 'Sağlık Sigortası', 'Hayat Sigortası', 'Konut Sigortası'];
  const uniqueTypeNames = (globalMainTypes && globalMainTypes.length > 0)
    ? globalMainTypes
    : (Object.keys(typeGroups || {}).length > 0
      ? Object.keys(typeGroups || {}).sort((a, b) => a.localeCompare(b, 'tr'))
      : defaultTypeNames);

  const [editingField, setEditingField] = useState(null);
  const [fieldValues, setFieldValues] = useState(record.extracted_data || {});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isTogglingTemplate, setIsTogglingTemplate] = useState(false);
  const [showCompanyTemplates, setShowCompanyTemplates] = useState(false);
  const [companyTemplates, setCompanyTemplates] = useState([]);
  const [openTemplateRecord, setOpenTemplateRecord] = useState(null);
  const [pdfSearchText, setPdfSearchText] = useState('');
  const [pdfSearchKey, setPdfSearchKey] = useState(0);
  const [zeyilTypes, setZeyilTypes] = useState(ZEYIL_OPTIONS);
  const [addingZeyilDef, setAddingZeyilDef] = useState(false);
  const [matchingZeyilAi, setMatchingZeyilAi] = useState(false);
  const pdfPaneRef = useRef(null);

  // Real-time polling for extraction updates
  const { isPolling } = useExtractionPolling(
    entityAPI,
    record?.id,
    record?.extraction_status,
    (updated) => {
      setRecord(updated);
      setFieldValues(updated.extracted_data || {});
    },
    onRefresh,
    isTemplateMode
  );

  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [newTemplateNumber, setNewTemplateNumber] = useState('');
  const [availableTemplates, setAvailableTemplates] = useState([]);
  const [isRenaming, setIsRenaming] = useState(false);

  const currentRecordId = record?.id;
  const currentRecordFileUrl = record?.template_file_url || record?.file_url;
  const canPersistTemplateChanges = Boolean(record?.id);
  const pdfUrl = record?.template_file_url || record?.file_url || '';
  const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  
  const pdfViewerUrl = pdfUrl
    ? (isMobile 
        ? `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(pdfUrl)}`
        : pdfUrl)
    : '';

  const showPdf = Boolean(record?.template_file_url || record?.file_url);
  const policyType = policyTypes && policyTypes.length > 0 ? policyTypes.find(p => p.id === record.policy_type_id) : null;
  const fields = policyType?.extraction_fields || [];

  const normalizeText = (value = '') => String(value).trim().toLowerCase()
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');

  const getDerivedDocumentType = (sourceRecord) => {
    const rawValue = String(sourceRecord?.document_type || sourceRecord?.extracted_data?.police_zeyil_adi || '').trim();
    const normalizedValue = normalizeText(rawValue);
    if (!normalizedValue) return null;
    if (['police', 'policee', 'policepolice', 'policepoliçe', 'policebelgesi', 'poliçe'].includes(normalizedValue)) {
      return 'Poliçe';
    }
    return 'Zeyil';
  };

  const getDerivedZeyilType = (sourceRecord) => {
    const documentType = getDerivedDocumentType(sourceRecord);
    if (documentType !== 'Zeyil') return null;
    return sourceRecord?.zeyil_type || sourceRecord?.extracted_data?.police_zeyil_adi || null;
  };

  const getFieldLabel = (key) => {
    if (POLICE_NO_VARIANTS.includes(key.toLowerCase())) return 'POLİÇE NO';
    if (FIELD_LABELS[key]) return FIELD_LABELS[key];
    const f = fields.find(f => f.key === key);
    return f?.label ? f.label.toUpperCase() : key.toUpperCase();
  };

  const isTemplateHiddenKey = (key) => isTemplateMode && TEMPLATE_HIDDEN_KEYS.has(key);

  const getColorForKey = (key) => {
    if (key === 'anatur' && !record.policy_type_id) {
      return 'bg-orange-50/70 border-orange-200/60 hover:border-orange-300 text-orange-950';
    }
    if (key === 'document_type' && !record.document_type) {
      return 'bg-orange-50/70 border-orange-200/60 hover:border-orange-300 text-orange-950';
    }
    if (key === 'zeyil' && record.document_type === 'Zeyil') {
      const zt = (record.zeyil_type || '').trim();
      if (!zt || zt.toLocaleLowerCase('tr-TR') === 'zeyil' || !['plus', 'minus', 'zero'].includes(zt)) {
        return 'bg-orange-50/70 border-orange-200/60 hover:border-orange-300 text-orange-950';
      }
    }
    return FIELD_COLORS[0];
  };

  const renderField = ({ key, label, applyColor = true }) => {
    const value = record.extracted_data?.[key];
    const colorClass = applyColor ? getColorForKey(key) : 'bg-slate-50 border-slate-200';

    return (
      <div key={key} className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${colorClass}`}>
        <div className="flex justify-between items-start mb-1">
          <p className="text-[11px] font-semibold opacity-60 mt-0.5">{label}</p>
        </div>
        {editingField === key ? (
          <div className="flex gap-1">
            <Input
              value={fieldValues[key] || ''}
              onChange={e => setFieldValues(prev => ({ ...prev, [key]: e.target.value }))}
              className="h-7 text-xs bg-white"
              autoFocus
              onKeyDown={e => {
                if (e.key === 'Enter') handleSaveFieldValue(key);
                if (e.key === 'Escape') {
                  setFieldValues(prev => ({ ...prev, [key]: value }));
                  setEditingField(null);
                }
              }}
            />
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-green-600 hover:text-green-700 hover:bg-green-50" onClick={() => handleSaveFieldValue(key)}>
              <Check className="w-3.5 h-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => {
              setFieldValues(prev => ({ ...prev, [key]: value }));
              setEditingField(null);
            }}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2 min-h-[20px]">
            <p className={`font-semibold text-sm break-words ${value == null || value === '' ? 'text-muted-foreground/40 italic' : 'text-foreground'}`}>
              {value != null && value !== '' ? formatValue(key, value) : 'Veri Yok'}
            </p>
            <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => {
              e.stopPropagation();
              setFieldValues(prev => ({ ...prev, [key]: value }));
              setEditingField(key);
            }}>
              <Pencil className="w-3 h-3 text-muted-foreground" />
            </Button>
          </div>
        )}
      </div>
    );
  };

  const handleSaveFieldValue = async (key) => {
    const newData = { ...record.extracted_data, [key]: fieldValues[key] };
    setRecord(prev => ({ ...prev, extracted_data: newData }));
    setEditingField(null);
    try {
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { extracted_data: newData });
      }
      toast.success('Veri güncellendi');
      if (onRefresh) onRefresh();
    } catch (e) {
      setRecord(prev => ({ ...prev, extracted_data: { ...(prev.extracted_data || {}), [key]: record.extracted_data?.[key] } }));
      setFieldValues(prev => ({ ...prev, [key]: record.extracted_data?.[key] }));
      toast.error('Hata: ' + e.message);
    }
  };

  const handleSaveAiPrompt = async () => {
    setSavingPrompt(true);
    const valueToSave = aiPrompt.trim() || null;
    const prevPrompt = record.ai_prompt;
    setRecord(prev => ({ ...prev, ai_prompt: valueToSave }));
    try {
      await entityAPI.update(record.id, { ai_prompt: valueToSave });
      toast.success('Yapay zeka notu kaydedildi');
      if (onRefresh) onRefresh();
    } catch (e) {
      setRecord(prev => ({ ...prev, ai_prompt: prevPrompt }));
      setAiPrompt(prevPrompt || '');
      toast.error('Hata: ' + e.message);
    } finally {
      setSavingPrompt(false);
    }
  };

  const renderEditableFields = () => {
    return (
      <div className="pt-2 space-y-6">
        <div>
          <div className="flex flex-col gap-2 mb-3">
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Temel Veriler</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-purple-600 border-purple-200 hover:bg-purple-50" onClick={() => {}} disabled={isAnalyzing}>
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Baştan Çıkar'}
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-primary border-primary/20 hover:bg-primary/10" onClick={() => {}} disabled={isAnalyzing}>
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Eksikleri Bul'}
              </Button>
              <Button size="sm" className="h-7 text-xs gap-1.5 bg-green-600 hover:bg-green-700 text-white" onClick={() => {}}>
                <Check className="w-3.5 h-3.5" />
                Tümünü Kaydet
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {renderField({ key: 'description', label: getFieldLabel('description') })}
            {renderField({ key: 'police_zeyil_adi', label: getFieldLabel('police_zeyil_adi') })}
            {renderField({ key: 'tanzim_tarihi', label: getFieldLabel('tanzim_tarihi') })}
            {renderField({ key: 'baslangic_tarihi', label: getFieldLabel('baslangic_tarihi') })}
            {renderField({ key: 'adi_soyadi', label: getFieldLabel('adi_soyadi') })}
            {renderField({ key: 'police_no', label: getFieldLabel('police_no') })}
            {renderField({ key: 'plaka', label: getFieldLabel('plaka') })}
            {renderField({ key: 'brüt_prim', label: getFieldLabel('brüt_prim') })}
          </div>
        </div>
      </div>
    );
  };


  const formatValue = (key, value) => {
    if (value == null) return <span className="text-muted-foreground/40">—</span>;
    const actualKey = POLICE_NO_VARIANTS.includes(key.toLowerCase()) ? 'police_no' : key;
    const f = fields.find(f => f.key === actualKey);
    if (f?.type === 'currency') {
      let numericValue = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, '.'));
      if (isNaN(numericValue)) numericValue = 0;
      const kur = typeof record.extracted_data?.kur === 'number' && record.extracted_data.kur > 1 ? record.extracted_data.kur : 1;
      numericValue = numericValue * kur;
      const formatted = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.abs(numericValue));
      if (numericValue < 0) return <span className="text-red-600 font-bold">{formatted}</span>;
      return <span>{formatted}</span>;
    }
    const dateKeys = ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi', 'baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi', 'bitis_tarihi', 'bitiş_tarihi'];
    const isDateField = f?.type === 'date' || dateKeys.includes(key);
    if (isDateField) {
      try {
        const date = new Date(value);
        if (!isNaN(date.getTime())) {
          const day = String(date.getDate()).padStart(2, '0');
          const month = String(date.getMonth() + 1).padStart(2, '0');
          const year = date.getFullYear();
          return `${day}-${month}-${year}`;
        }
      } catch {}
      return String(value);
    }
    return String(value);
  };

  const handleSearchInPdf = (text) => {
    setPdfSearchText(text);
    setPdfSearchKey(prev => prev + 1);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
      setTimeout(() => {
        pdfPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
    }
  };

  const handleAutoAnalyze = async () => {
    setIsAnalyzing(true);
    try {
      if (!isTemplateMode || (isTemplateMode && currentRecordId === record.id)) {
        await entityAPI.update(record.id, { extraction_status: 'processing' });
      }
      if (onRefresh) await onRefresh();

      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }

      const enhancedPrompt = aiPrompt.trim() || `Zeyil primini belirlerken dikkat et: Net Prim = 0.00 ise "Pirimsiz", negatif ise "Eksi Primli", pozitif ise "Artı Primli" olarak kategorize et.`;

      const res = await base44.functions.invoke('extractPdfData', {
        record_id: currentRecordId,
        file_url: currentRecordFileUrl,
        force_extract: false,
        ai_prompt: enhancedPrompt,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

      if (res.data?.success || res.data?.skipped) {
        if (onRefresh) await onRefresh();
        const updatedRecords = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updatedRecords && updatedRecords.length > 0) {
          setRecord(updatedRecords[0]);
          setFieldValues(updatedRecords[0].extracted_data || {});
          if (res.data?.skipped) {
            toast.info(res.data.message || 'Eksik veri bulunamadı.');
          } else {
            const extractedKeys = Object.keys(updatedRecords[0].extracted_data || {}).filter(k => !k.startsWith('_'));
            const hasRealData = extractedKeys.some(k => {
              const v = updatedRecords[0].extracted_data[k];
              return v != null && v !== '' && v !== 'NULL' && k !== 'description';
            });
            if (hasRealData) {
              toast.success('Yapay zeka analizi tamamlandı');
            } else {
              toast.warning('Analiz tamamlandı ancak PDF\'den veri çıkarılamadı. Şablonu kontrol edin veya yapay zeka notuna ipucu ekleyin.');
            }
          }
        }
      } else {
        throw new Error(res.data?.error || 'Bilinmeyen bir hata oluştu');
      }
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
      if (!isTemplateMode && record?.id) await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: errorMessage });
      setRecord(prev => ({ ...prev, extraction_status: 'failed', extraction_error: errorMessage }));
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReextractAll = async () => {
    setIsAnalyzing(true);
    try {
      const preservedData = record.extracted_data?.description ? { description: record.extracted_data.description } : {};
      const resetPayload = {
        extraction_status: 'processing',
        extracted_data: preservedData,
        policy_type_id: null,
        policy_type_name: null,
        document_type: null,
        zeyil_type: null
      };
      if (!isTemplateMode) await entityAPI.update(record.id, resetPayload);
      setRecord(prev => ({ ...prev, ...resetPayload, document_type: null, zeyil_type: null }));
      setFieldValues(preservedData);
      setZeyilValue('');
      if (onRefresh) onRefresh();

      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }

      const enhancedPrompt = aiPrompt.trim() || `Zeyil primini belirlerken dikkat et: Net Prim = 0.00 ise "Pirimsiz", negatif ise "Eksi Primli", pozitif ise "Artı Primli" olarak kategorize et.`;

      const res = await base44.functions.invoke('extractPdfData', {
        record_id: currentRecordId,
        file_url: currentRecordFileUrl,
        force_extract: true,
        ai_prompt: enhancedPrompt,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

      if (res.data?.success || res.data?.skipped) {
        if (onRefresh) await onRefresh();
        const updatedRecords = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updatedRecords && updatedRecords.length > 0) {
          setRecord(updatedRecords[0]);
          setFieldValues(updatedRecords[0].extracted_data || {});
          const extractedKeys = Object.keys(updatedRecords[0].extracted_data || {}).filter(k => !k.startsWith('_'));
          const hasRealData = extractedKeys.some(k => {
            const v = updatedRecords[0].extracted_data[k];
            return v != null && v !== '' && v !== 'NULL' && k !== 'description';
          });
          if (hasRealData) {
            toast.success('Yapay zeka analizi baştan yapılarak veriler çekildi');
          } else {
            toast.warning('Analiz tamamlandı ancak PDF\'den veri çıkarılamadı. Şablonu kontrol edin veya yapay zeka notuna ipucu ekleyin.');
          }
        }
      } else {
        throw new Error(res.data?.error || 'Bilinmeyen bir hata oluştu');
      }
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
      if (!isTemplateMode && record?.id) await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: errorMessage });
      setRecord(prev => ({ ...prev, extraction_status: 'failed', extraction_error: errorMessage }));
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveFieldValue = async (key) => {
    const newData = { ...record.extracted_data, [key]: fieldValues[key] };
    setRecord(prev => ({ ...prev, extracted_data: newData }));
    setEditingField(null);
    try {
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { extracted_data: newData });
      }
      toast.success('Veri güncellendi');
      if (onRefresh) onRefresh();
    } catch (e) {
      setRecord(prev => ({ ...prev, extracted_data: { ...(prev.extracted_data || {}), [key]: record.extracted_data?.[key] } }));
      setFieldValues(prev => ({ ...prev, [key]: record.extracted_data?.[key] }));
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    }
  };

  const handleSaveAll = async () => {
    try {
      const docType = record.document_type || getDerivedDocumentType(record) || null;
      if (docType === 'Zeyil' && !record.zeyil_type) {
        toast.error('Zeyil türü seçilmeden kayıt yapılamaz. Lütfen Zeyil Türü seçiniz.');
        return;
      }

      const newData = { ...record.extracted_data, ...fieldValues };
      delete newData._auto_assigned_document_type;
      const newPrompt = aiPrompt.trim() || null;

      await entityAPI.update(record.id, {
        extracted_data: newData,
        ai_prompt: newPrompt,
        document_type: docType,
        zeyil_type: record.zeyil_type || null
      });

      setRecord(prev => ({ ...prev, extracted_data: newData, ai_prompt: newPrompt, document_type: docType }));
      setEditingField(null);
      toast.success(isTemplateMode ? 'Referans şablon güncellendi' : 'Tüm değişiklikler kaydedildi');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Kayıt hatası: ' + e.message);
    }
  };

  const renderField = ({ key, label, applyColor = true }) => {
    const value = record.extracted_data?.[key];
    const colorClass = applyColor ? getColorForKey(key) : 'bg-slate-50 border-slate-200';

    return (
      <div key={key} className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${colorClass}`}>
        <div className="flex justify-between items-start mb-1">
          <p className="text-[11px] font-semibold opacity-60 mt-0.5">{label}</p>
          {key === 'description' && record.used_template_number && !isTemplateMode && (
            <div className="flex items-center gap-1 bg-amber-100/80 text-amber-800 px-2 py-0.5 rounded border border-amber-200 text-[10px] font-medium">
              <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
              Kullanılan Şablon: {record.used_template_number}
            </div>
          )}
          {key === 'description' && isTemplateMode && record.template_number && (
            <div className="flex items-center gap-1 bg-amber-100/80 text-amber-800 px-2 py-0.5 rounded border border-amber-200 text-[10px] font-medium">
              <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
              Referans Şablon: {record.template_number}
            </div>
          )}
        </div>
        {editingField === key ? (
          <div className="flex gap-1">
            <Input
              value={fieldValues[key] || ''}
              onChange={e => setFieldValues(prev => ({ ...prev, [key]: e.target.value }))}
              className="h-7 text-xs bg-white"
              autoFocus
              onKeyDown={e => {
                if (e.key === 'Enter') handleSaveFieldValue(key);
                if (e.key === 'Escape') {
                  setFieldValues(prev => ({ ...prev, [key]: value }));
                  setEditingField(null);
                }
              }}
            />
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-green-600 hover:text-green-700 hover:bg-green-50" onClick={() => handleSaveFieldValue(key)}>
              <Check className="w-3.5 h-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => {
              setFieldValues(prev => ({ ...prev, [key]: value }));
              setEditingField(null);
            }}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2 min-h-[20px]">
            <p className={`font-semibold text-sm break-words ${value == null || value === '' ? 'text-muted-foreground/40 italic' : 'text-foreground'}`}>
              {value != null && value !== '' ? formatValue(key, value) : 'Veri Yok'}
            </p>
            <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => {
              e.stopPropagation();
              setFieldValues(prev => ({ ...prev, [key]: value }));
              setEditingField(key);
            }}>
              <Pencil className="w-3 h-3 text-muted-foreground" />
            </Button>
          </div>
        )}
      </div>
    );
  };

  const renderEditableFields = () => {
    return (
      <div className="pt-2 space-y-6">
        <div>
          <div className="flex flex-col gap-2 mb-3">
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Temel Veriler</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-purple-600 border-purple-200 hover:bg-purple-50" onClick={handleReextractAll} disabled={isAnalyzing}>
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Baştan Çıkar'}
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-primary border-primary/20 hover:bg-primary/10" onClick={handleAutoAnalyze} disabled={isAnalyzing}>
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Eksikleri Bul'}
              </Button>
              <Button size="sm" className="h-7 text-xs gap-1.5 bg-green-600 hover:bg-green-700 text-white" onClick={handleSaveAll}>
                <Check className="w-3.5 h-3.5" />
                Tümünü Kaydet
              </Button>
              {!isTemplateMode && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50" onClick={() => toast.info('Şablon modali üzerinden referans yapılabilir')} disabled={isTogglingTemplate}>
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  Referans Yap
                </Button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <div className={`p-2.5 border rounded-lg group shadow-sm ${getColorForKey('sirket')}`}>
              <p className="text-[11px] font-semibold opacity-60 mb-1">ŞİRKET</p>
              <p className="font-semibold text-sm">{record.company_name || 'Veri Yok'}</p>
            </div>

            {renderField({ key: 'description', label: getFieldLabel('description') })}

            <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('anatur')}`}>
              <p className="text-[11px] font-semibold opacity-60 mb-1">ANA TÜR</p>
              <p className="font-semibold text-sm">{record.policy_type_name || 'Veri Yok'}</p>
            </div>

            <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('document_type')}`}>
              <p className="text-[11px] font-semibold opacity-60 mb-1">BELGE TÜRÜ</p>
              <p className="font-semibold text-sm">{record.document_type || getDerivedDocumentType(record) || 'Veri Yok'}</p>
            </div>

            {(record.document_type || getDerivedDocumentType(record)) === 'Zeyil' && (
              <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('zeyil')}`}>
                <p className="text-[11px] font-semibold opacity-60 mb-1">ZEYİL TÜRÜ</p>
                <p className="font-semibold text-sm">{record.zeyil_type || 'Veri Yok'}</p>
              </div>
            )}

            {(() => {
              const shownLabels = new Set();
              return STANDARD_EXTRACTION_FIELDS.filter(f => {
                const group = DUPLICATE_GROUPS.find(g => g.includes(f.key));
                if (group) {
                  if (group.some(k => shownLabels.has(k))) return false;
                }
                shownLabels.add(f.key);
                if (HIGHLIGHT_KEYS.has(f.key)) return false;
                if (isTemplateHiddenKey(f.key)) return false;
                return true;
              }).map(renderField);
            })()}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className={showPdf ? 'max-w-[98vw] w-[98vw] max-h-[98vh] h-[98vh] flex flex-col overflow-hidden p-3 md:p-4' : 'max-w-[98vw] md:max-w-5xl max-h-[95vh] overflow-y-auto'}>
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 flex-wrap text-base md:text-lg">
            <FileText className="w-5 h-5 text-primary shrink-0" />
            <span>{isTemplateMode ? 'Şablon Detayı' : 'Poliçe Detayı'}</span>
            {!isTemplateMode && record?.extraction_status === 'processing' && (
              <Badge variant="secondary" className="bg-blue-100 text-blue-700 gap-1 border-blue-200 animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                İşleniyor...
              </Badge>
            )}
            {isTemplateMode && record.template_number && (
              <Badge variant="secondary" className="bg-amber-100 text-amber-700 gap-1 border-amber-200">
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> {record.template_number}
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className={showPdf ? 'flex flex-col md:flex-row gap-3 md:gap-4 overflow-hidden flex-1 min-h-0 w-full' : 'space-y-5'}>
          {showPdf && (
            <div ref={pdfPaneRef} className="flex-1 min-w-0 h-[60vh] md:h-full relative flex flex-col overflow-hidden">
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground shrink-0">
                <div className="flex items-center justify-between">
                  <span>Sağdaki maddelere tıklayarak PDF'te arama yapabilirsiniz.</span>
                  <div className="flex items-center gap-2">
                    <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap">
                      <ExternalLink className="w-3.5 h-3.5" /> Yeni sekmede aç
                    </a>
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onClose}>
                      PDF'yi kapat
                    </Button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={pdfSearchText}
                    onChange={(e) => setPdfSearchText(e.target.value)}
                    placeholder="PDF içinde ara..."
                    className="h-8 bg-background text-sm flex-1"
                    onKeyDown={(e) => { if (e.key === 'Enter' && pdfSearchText.trim()) setPdfSearchKey(prev => prev + 1); }}
                  />
                  <Button type="button" size="sm" className="h-8 px-4 text-xs" onClick={() => { if (pdfSearchText.trim()) setPdfSearchKey(prev => prev + 1); }}>
                    Ara
                  </Button>
                </div>
              </div>
              <div className="flex-1 min-h-0 mt-2 overflow-hidden">
                <iframe
                  key={`pdf-${currentRecordId}-${pdfSearchKey}`}
                  src={pdfSearchText.trim() && pdfSearchKey > 0
                    ? (isMobile 
                        ? `${pdfViewerUrl}#search=${encodeURIComponent(pdfSearchText.trim())}&phrase=true&highlightAll=true`
                        : `${pdfViewerUrl}#search=${encodeURIComponent(pdfSearchText.trim())}`)
                    : (isMobile ? `${pdfViewerUrl}#zoom=page-width` : `${pdfViewerUrl}#view=FitH`)}
                  className="w-full h-full rounded-lg border border-border bg-white"
                  title="Poliçe PDF"
                />
              </div>
            </div>
          )}
          {!hideEditableFields ? (
            <div className={showPdf ? 'w-full md:w-[560px] md:shrink-0 overflow-y-auto space-y-5 md:pr-1 flex-1 min-h-0' : 'space-y-5'}>
              {renderEditableFields()}
              <AiInsightsPanel record={record} isTemplateMode={isTemplateMode} onRecordUpdate={(updated) => { setRecord(updated); setFieldValues(updated.extracted_data || {}); }} onSearchInPdf={handleSearchInPdf} />
              <div className="p-4 bg-purple-50/50 border border-purple-100 rounded-xl space-y-3">
                <div className="flex items-center gap-2 text-purple-800">
                  <BrainCircuit className="w-4 h-4" />
                  <h3 className="font-semibold text-sm">Yapay Zekaya Özel Not</h3>
                </div>
                <Textarea value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} placeholder="Yapay zeka için özel talimat..." className="text-xs min-h-[80px] bg-white border-purple-200 resize-y" />
                <div className="flex justify-end">
                  <Button size="sm" variant="outline" onClick={handleSaveAiPrompt} disabled={savingPrompt || aiPrompt === (record.ai_prompt || '')} className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white border-transparent">
                    {savingPrompt ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Check className="w-3 h-3 mr-1" />}
                    Kaydet
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className={showPdf ? 'w-full md:w-[560px] md:shrink-0 overflow-y-auto space-y-4 md:pr-1 flex-1 min-h-0' : 'space-y-4'}>
              <AiInsightsPanel record={record} isTemplateMode={isTemplateMode} onRecordUpdate={(updated) => { setRecord(updated); setFieldValues(updated.extracted_data || {}); }} />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}