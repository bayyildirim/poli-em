import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { FileText, ExternalLink, Pencil, Check, X, AlertCircle, Loader2, RefreshCw, Wand2, Star, BrainCircuit } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const ZEYIL_OPTIONS = ['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği'];

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Bu belge normal bir poliçe mi, yoksa zeyilname/ek belge mi?', is_required: false },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Poliçenin başlangıç tarihi', is_required: false },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Poliçe numarası', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false }
];

export default function PolicyDetailModal({ record: initialRecord, policyTypes, companies = [], typeGroups = {}, globalMainTypes = [], isTemplateMode = false, onClose, onRefresh }) {
  const entityAPI = isTemplateMode ? base44.entities.PolicyTemplate : base44.entities.PolicyRecord;
  const [record, setRecord] = useState(initialRecord);
  const [isUpdatingType, setIsUpdatingType] = useState(false);
  const [editingZeyil, setEditingZeyil] = useState(false);
  const [zeyilValue, setZeyilValue] = useState(record.zeyil_type || '');
  const [savingZeyil, setSavingZeyil] = useState(false);
  
  const [aiPrompt, setAiPrompt] = useState(record.ai_prompt || '');
  const [savingPrompt, setSavingPrompt] = useState(false);
  
  const [showNewTypeForm, setShowNewTypeForm] = useState(!initialRecord.policy_type_id);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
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

  const currentRecordId = record?.id;
  const currentRecordFileUrl = record?.template_file_url || record?.file_url;

  const findLinkedPolicyRecord = async () => {
    if (!isTemplateMode || !record?.company_id) return null;
    const matches = await base44.entities.PolicyRecord.filter({ company_id: record.company_id }, '-updated_date', 200);
    const templateDescription = normalizeText(record?.extracted_data?.description);
    const templatePolicyNo = normalizeText(record?.extracted_data?.police_no);
    const templatePlate = normalizeText(record?.extracted_data?.plaka || record?.extracted_data?.arac_plaka);

    return (matches || []).find(item => {
      const itemDescription = normalizeText(item?.extracted_data?.description);
      const itemPolicyNo = normalizeText(item?.extracted_data?.police_no);
      const itemPlate = normalizeText(item?.extracted_data?.plaka || item?.extracted_data?.arac_plaka);

      const sameDescription = templateDescription && itemDescription && itemDescription === templateDescription;
      const samePolicyNo = templatePolicyNo && itemPolicyNo && itemPolicyNo === templatePolicyNo;
      const samePlate = templatePlate && itemPlate && itemPlate === templatePlate;

      return sameDescription || samePolicyNo || (samePlate && sameDescription);
    }) || null;
  };

  useEffect(() => {
    setRecord(initialRecord);
    setZeyilValue(initialRecord.zeyil_type || '');
    setAiPrompt(initialRecord.ai_prompt || '');
    if (!editingField) {
      setFieldValues(initialRecord.extracted_data || {});
    }
  }, [initialRecord]);

  useEffect(() => {
    if (!editingField) {
      setFieldValues(record.extracted_data || {});
    }
  }, [record.extracted_data, editingField]);
  const [pdfSearchText, setPdfSearchText] = useState('');
  const [zeyilTypes, setZeyilTypes] = useState(ZEYIL_OPTIONS);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const user = await base44.auth.me();
        if (!user) return;
        const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
        for (const setting of settings) {
          if (setting.zeyil_type_groups) {
            const parsedGroups = JSON.parse(setting.zeyil_type_groups);
            setZeyilTypes(Object.keys(parsedGroups || {}));
            return;
          }
          if (setting.zeyil_types) {
            const parsedTypes = JSON.parse(setting.zeyil_types);
            setZeyilTypes(Array.isArray(parsedTypes) ? parsedTypes : Object.keys(parsedTypes || {}));
            return;
          }
        }
      } catch (e) {}
    };
    fetchSettings();
  }, []);



  const formatDateTR = (dateStr) => {
    if (!dateStr) return '-';
    try {
      const isoStr = String(dateStr).includes('Z') ? dateStr : dateStr + 'Z';
      const date = new Date(isoStr);
      if (isNaN(date.getTime())) return '-';
      
      const istanbulTime = new Date(date.getTime() + 3 * 60 * 60 * 1000);
      
      const day = String(istanbulTime.getUTCDate()).padStart(2, '0');
      const month = String(istanbulTime.getUTCMonth() + 1).padStart(2, '0');
      const year = istanbulTime.getUTCFullYear();
      const hour = String(istanbulTime.getUTCHours()).padStart(2, '0');
      const minute = String(istanbulTime.getUTCMinutes()).padStart(2, '0');
      
      return `${day}.${month}.${year} ${hour}:${minute}`;
    } catch { return '-'; }
  };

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

  const handleToggleTemplate = async () => {
    setIsTogglingTemplate(true);
    try {
      const desc = record.extracted_data?.description;
      if (!desc) {
        toast.error('Poliçe açıklaması/başlığı boş olamaz. Lütfen önce YZ ile analiz edin.');
        setIsTogglingTemplate(false);
        return;
      }

      const existingTemplates = await base44.entities.PolicyTemplate.filter({
        company_id: record.company_id
      });

      const matchingTemplates = existingTemplates.filter(t => normalizeText(t.extracted_data?.description) === normalizeText(desc));

      if (matchingTemplates.length > 0) {
        const confirmed = window.confirm('Bu şirket ve poliçe başlığı için zaten onaylı bir şablon var. Eski şablonun üzerine yazılsın mı?');
        if (!confirmed) {
          setIsTogglingTemplate(false);
          return;
        }
        for (const old of matchingTemplates) {
          await base44.entities.PolicyTemplate.delete(old.id);
        }
      }

      // Yeni şablon numarası üret (SBL-001, SBL-002, ...)
      const allTemplates = await base44.entities.PolicyTemplate.list();
      const existingNumbers = allTemplates
        .map(t => t.template_number)
        .filter(n => n && /^SBL-\d+$/.test(n))
        .map(n => parseInt(n.replace('SBL-', ''), 10));
      const maxNum = existingNumbers.length > 0 ? Math.max(...existingNumbers) : 0;
      const newNumber = `SBL-${String(maxNum + 1).padStart(3, '0')}`;

      // Save template file if needed
      let finalFileUrl = record.file_url;
      if (!record.template_file_url && !isTemplateMode) {
        try {
          const res = await base44.functions.invoke('saveTemplateFile', { record_id: record.id });
          if (res.data?.success) {
            finalFileUrl = res.data.template_file_url;
            await entityAPI.update(record.id, { template_file_url: finalFileUrl });
          }
        } catch (e) {
          console.error("Failed to save permanent template file", e);
        }
      } else if (record.template_file_url) {
        finalFileUrl = record.template_file_url;
      }

      await base44.entities.PolicyTemplate.create({
        company_id: record.company_id,
        company_name: record.company_name,
        policy_type_id: record.policy_type_id,
        policy_type_name: record.policy_type_name,
        template_number: newNumber,
        file_url: finalFileUrl,
        extracted_data: record.extracted_data,
        document_type: record.document_type || (String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : null),
        zeyil_type: record.zeyil_type || null,
        ai_prompt: record.ai_prompt
      });

      if (!isTemplateMode) {
        await entityAPI.update(record.id, { 
          used_template_number: newNumber,
          extraction_status: 'completed',
          extraction_error: null
        });
        setRecord(prev => ({
          ...prev, 
          used_template_number: newNumber,
          extraction_status: 'completed',
          extraction_error: null
        }));
      }

      // Resume pending_template records
      try {
        const blockedRecords = await base44.entities.PolicyRecord.filter({
          company_id: record.company_id,
          extraction_status: 'pending_template'
        });
        for (const blocked of blockedRecords) {
          if (blocked.id !== record.id) {
            await base44.entities.PolicyRecord.update(blocked.id, {
              extraction_status: 'pending',
              extraction_error: null
            });
          }
        }
      } catch (e) {
        console.error("Blocked records could not be resumed", e);
      }

      toast.success('Referans şablon başarıyla oluşturuldu. Bekleyen diğer poliçeler işleme alındı.');
      if (onRefresh) onRefresh();
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setIsTogglingTemplate(false);
    }
  };

  const handleAutoAnalyze = async () => {
   setIsAnalyzing(true);
   try {
     if (!isTemplateMode) await entityAPI.update(record.id, { extraction_status: 'processing' });
     if (onRefresh) await onRefresh();

     if (!currentRecordId || !currentRecordFileUrl) {
       toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
       return;
     }

     const targetRecord = isTemplateMode ? await findLinkedPolicyRecord() : record;
     const targetRecordId = targetRecord?.id || currentRecordId;
     const targetFileUrl = targetRecord?.file_url || currentRecordFileUrl;
     const templateUsesLinkedRecord = isTemplateMode && Boolean(targetRecord?.id && targetRecord.id !== currentRecordId);

     const res = await base44.functions.invoke('extractPdfData', { 
       record_id: targetRecordId, 
       file_url: targetFileUrl,
       force_extract: true,
       ai_prompt: aiPrompt.trim() || undefined,
       police_zeyil_adi: zeyilValue.trim() || undefined
     });
      
      if (res.data?.success || res.data?.skipped) {
        if (res.data?.skipped) {
          toast.info(res.data.message || 'Eksik veri bulunamadı.');
        } else {
          toast.success('Yapay zeka analizi tamamlandı');
        }
        
        // Veritabanından en güncel halini al (şirket/tür vb. değişmiş olabilir)
        if (onRefresh) await onRefresh();
        const updatedRecords = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updatedRecords && updatedRecords.length > 0 && (!templateUsesLinkedRecord || !isTemplateMode)) {
          setRecord(updatedRecords[0]);
          setFieldValues(updatedRecords[0].extracted_data || {});
        } else if (isTemplateMode && refreshedTargetRecord) {
          const mergedTemplateRecord = {
            ...record,
            policy_type_id: refreshedTargetRecord.policy_type_id || record.policy_type_id,
            policy_type_name: refreshedTargetRecord.policy_type_name || record.policy_type_name,
            document_type: refreshedTargetRecord.document_type || getDerivedDocumentType(refreshedTargetRecord) || getDerivedDocumentType(record),
            zeyil_type: refreshedTargetRecord.zeyil_type || getDerivedZeyilType(refreshedTargetRecord) || record.zeyil_type,
            extracted_data: refreshedTargetRecord.extracted_data || record.extracted_data,
            ai_prompt: refreshedTargetRecord.ai_prompt || record.ai_prompt
          };
          await entityAPI.update(record.id, {
            policy_type_id: mergedTemplateRecord.policy_type_id,
            policy_type_name: mergedTemplateRecord.policy_type_name,
            document_type: mergedTemplateRecord.document_type,
            zeyil_type: mergedTemplateRecord.zeyil_type,
            extracted_data: mergedTemplateRecord.extracted_data,
            ai_prompt: mergedTemplateRecord.ai_prompt
          });
          if (!refreshedTargetRecord.document_type && mergedTemplateRecord.document_type) {
            await base44.entities.PolicyRecord.update(refreshedTargetRecord.id, {
              document_type: mergedTemplateRecord.document_type,
              zeyil_type: mergedTemplateRecord.zeyil_type
            });
          }
          setRecord(mergedTemplateRecord);
          setFieldValues(mergedTemplateRecord.extracted_data || {});
        }
      } else {
        throw new Error(res.data?.error || 'Bilinmeyen bir hata oluştu');
      }
    } catch (e) {
      const rawErrorMessage = e?.response?.data?.error || e.message;
      const errorMessage = rawErrorMessage === 'İşlem yapılacak kayıt artık sistemde yok.'
        ? 'Bu kayıt artık listede yok. Sayfayı yenileyip tekrar deneyin.'
        : rawErrorMessage;
      toast.error('Hata: ' + errorMessage);
      if (!isTemplateMode && record?.id) await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: errorMessage });
      setRecord(prev => ({...prev, extraction_status: 'failed', extraction_error: errorMessage}));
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
        policy_type_name: null
      };
      if (!isTemplateMode) await entityAPI.update(record.id, resetPayload);
      else await entityAPI.update(record.id, { extracted_data: preservedData });
      setRecord(prev => ({...prev, ...resetPayload}));
      setFieldValues(preservedData);
      if (onRefresh) onRefresh();

      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }

      const targetRecord = isTemplateMode ? await findLinkedPolicyRecord() : record;
      const targetRecordId = targetRecord?.id || currentRecordId;
      const targetFileUrl = targetRecord?.file_url || currentRecordFileUrl;
      const templateUsesLinkedRecord = isTemplateMode && Boolean(targetRecord?.id && targetRecord.id !== currentRecordId);

      const res = await base44.functions.invoke('extractPdfData', { 
        record_id: targetRecordId, 
        file_url: targetFileUrl,
        force_extract: true,
        force_reextract_all: true,
        ai_prompt: aiPrompt.trim() || undefined,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

      const refreshedTargetRecord = isTemplateMode && targetRecordId
        ? (await base44.entities.PolicyRecord.filter({ id: targetRecordId }, null, 1))[0] || targetRecord
        : targetRecord;
      
      if (res.data?.success || res.data?.skipped) {
        toast.success('Yapay zeka analizi baştan yapılarak tüm veriler çekildi');
        
        if (onRefresh) await onRefresh();
        const updatedRecords = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updatedRecords && updatedRecords.length > 0 && (!templateUsesLinkedRecord || !isTemplateMode)) {
          setRecord(updatedRecords[0]);
          setFieldValues(updatedRecords[0].extracted_data || {});
        } else if (isTemplateMode && refreshedTargetRecord) {
          const mergedTemplateRecord = {
            ...record,
            policy_type_id: refreshedTargetRecord.policy_type_id || record.policy_type_id,
            policy_type_name: refreshedTargetRecord.policy_type_name || record.policy_type_name,
            document_type: refreshedTargetRecord.document_type || getDerivedDocumentType(refreshedTargetRecord) || getDerivedDocumentType(record),
            zeyil_type: refreshedTargetRecord.zeyil_type || getDerivedZeyilType(refreshedTargetRecord) || record.zeyil_type,
            extracted_data: refreshedTargetRecord.extracted_data || record.extracted_data,
            ai_prompt: refreshedTargetRecord.ai_prompt || record.ai_prompt
          };
          await entityAPI.update(record.id, {
            policy_type_id: mergedTemplateRecord.policy_type_id,
            policy_type_name: mergedTemplateRecord.policy_type_name,
            document_type: mergedTemplateRecord.document_type,
            zeyil_type: mergedTemplateRecord.zeyil_type,
            extracted_data: mergedTemplateRecord.extracted_data,
            ai_prompt: mergedTemplateRecord.ai_prompt
          });
          if (!refreshedTargetRecord.document_type && mergedTemplateRecord.document_type) {
            await base44.entities.PolicyRecord.update(refreshedTargetRecord.id, {
              document_type: mergedTemplateRecord.document_type,
              zeyil_type: mergedTemplateRecord.zeyil_type
            });
          }
          setRecord(mergedTemplateRecord);
          setFieldValues(mergedTemplateRecord.extracted_data || {});
        }
      } else {
        throw new Error(res.data?.error || 'Bilinmeyen bir hata oluştu');
      }
    } catch (e) {
      const rawErrorMessage = e?.response?.data?.error || e.message;
      const errorMessage = rawErrorMessage === 'İşlem yapılacak kayıt artık sistemde yok.'
        ? 'Bu kayıt artık listede yok. Sayfayı yenileyip tekrar deneyin.'
        : rawErrorMessage;
      toast.error('Hata: ' + errorMessage);
      if (!isTemplateMode && record?.id) await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: errorMessage });
      setRecord(prev => ({...prev, extraction_status: 'failed', extraction_error: errorMessage}));
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveFieldValue = async (key) => {
    try {
      const newData = { ...record.extracted_data, [key]: fieldValues[key] };
      await entityAPI.update(record.id, { extracted_data: newData });
      setRecord({ ...record, extracted_data: newData });
      setEditingField(null);
      toast.success('Veri güncellendi');
      if (onRefresh) onRefresh();
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    }
  };

  const handleSaveZeyil = async () => {
    setSavingZeyil(true);
    try {
      const newZeyilType = zeyilValue.trim() || null;
      const newDocumentType = newZeyilType ? 'Zeyil' : 'Poliçe';
      const newData = { ...record.extracted_data, police_zeyil_adi: newZeyilType || 'Poliçe' };
      await entityAPI.update(record.id, { extracted_data: newData, document_type: newDocumentType, zeyil_type: newZeyilType });
      setRecord({ ...record, extracted_data: newData, document_type: newDocumentType, zeyil_type: newZeyilType });
      setEditingZeyil(false);
      toast.success('Zeyil güncellendi');
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setSavingZeyil(false);
    }
  };

  const handleSaveAiPrompt = async () => {
    setSavingPrompt(true);
    try {
      const valueToSave = aiPrompt.trim() || null;
      await entityAPI.update(record.id, { ai_prompt: valueToSave });
      setRecord({ ...record, ai_prompt: valueToSave });
      toast.success('Yapay zeka notu kaydedildi');
      if (onRefresh) onRefresh();
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleSaveAll = async () => {
    try {
      const newData = { ...record.extracted_data, ...fieldValues };
      const newPrompt = aiPrompt.trim() || null;
      
      await entityAPI.update(record.id, { 
        extracted_data: newData,
        ai_prompt: newPrompt,
        document_type: record.document_type || null,
        zeyil_type: record.zeyil_type || null
      });
      
      setRecord(prev => ({ ...prev, extracted_data: newData, ai_prompt: newPrompt }));
      setEditingField(null);
      
      toast.success(isTemplateMode ? 'Referans şablon güncellendi ve tüm değişiklikler kaydedildi' : 'Tüm değişiklikler kaydedildi');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Kayıt hatası: ' + e.message);
    }
  };

  const policyType = policyTypes.find(p => p.id === record.policy_type_id);
  const fields = policyType?.extraction_fields || [];
  const policeNoVariants = ['yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];

  const labelMap = {
    company_name: 'ŞİRKET',
    policy_type_name: 'ANA TÜR',
    document_type: 'POLİÇE',
    zeyil_type: 'ZEYİL',
    police_zeyil_adi: 'POLİÇE/ZEYİL',
    baslangic_tarihi: 'BAŞLANGIÇ',
    başlangıç_tarihi: 'BAŞLANGIÇ',
    bitis_tarihi: 'BİTİŞ',
    bitiş_tarihi: 'BİTİŞ',
    adi_soyadi: 'SİGORTALI',
    adı_soyadı: 'SİGORTALI',
    sigortali_adi: 'SİGORTALI',
    sigortalı_adı: 'SİGORTALI',
    police_no: 'POLİÇE NO',
    plaka: 'PLAKA',
    arac_plaka: 'PLAKA',
    araç_plaka: 'PLAKA',
    brüt_prim: 'BRÜT PRİM',
    prim: 'PRİM',
    düzenleme_tarihi: 'DÜZENLEME TARİHİ',
    para_birimi: 'PARA BİRİMİ',
    kur: 'KUR',
    description: 'AÇIKLAMA / TANIMLANAN BÖLGE',
  };

  const getFieldLabel = (key) => {
    if (policeNoVariants.includes(key.toLowerCase())) return 'POLİÇE NO';
    if (labelMap[key]) return labelMap[key];
    const f = fields.find(f => f.key === key);
    return f?.label ? f.label.toUpperCase() : key.toUpperCase();
  };

  const formatValue = (key, value) => {
    if (value == null) return <span className="text-muted-foreground/40">—</span>;
    const actualKey = policeNoVariants.includes(key.toLowerCase()) ? 'police_no' : key;
    const f = fields.find(f => f.key === actualKey);
    if (f?.type === 'currency') {
      let numericValue = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, '.'));
      if (isNaN(numericValue)) numericValue = 0;
      
      // Döviz kurunu uygula
      const kur = typeof record.extracted_data?.kur === 'number' && record.extracted_data.kur > 1
        ? record.extracted_data.kur
        : 1;
      const paraBirimi = String(record.extracted_data?.para_birimi || 'TRY').trim().toUpperCase();
      numericValue = numericValue * kur;
      
      const zeyilStatus = String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      if (zeyilStatus.includes('iptal')) {
        numericValue = -Math.abs(numericValue);
      }
      
      const formatted = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.abs(numericValue));

      if (numericValue < 0) {
        return <span className="text-red-600 font-bold">{formatted}</span>;
      }
      return <span>{formatted}</span>;
    }
    if (f?.type === 'date') {
      try {
        const date = new Date(value);
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        return `${day}-${month}-${year}`;
      } catch { return String(value); }
    }
    return String(value);
  };

  const standardFieldsToDisplay = [];
  const otherFieldsToDisplay = [];
  const addedKeys = new Set(['description', 'police_zeyil_adi']);
  
  STANDARD_EXTRACTION_FIELDS.forEach(f => {
    if (!addedKeys.has(f.key)) {
      standardFieldsToDisplay.push({ key: f.key, label: f.label });
      addedKeys.add(f.key);
    }
  });

  if (policyType?.extraction_fields) {
    policyType.extraction_fields.forEach(f => {
      const actualKey = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
      if (!addedKeys.has(actualKey)) {
        otherFieldsToDisplay.push({ key: actualKey, label: f.label ? f.label.toUpperCase() : getFieldLabel(actualKey) });
        addedKeys.add(actualKey);
      }
    });
  }

  if (record.extracted_data) {
    Object.keys(record.extracted_data).forEach(k => {
      const actualKey = policeNoVariants.includes(k.toLowerCase()) ? 'police_no' : k;
      if (!addedKeys.has(actualKey)) {
        otherFieldsToDisplay.push({ key: actualKey, label: getFieldLabel(actualKey) });
        addedKeys.add(actualKey);
      }
    });
  }

  const fieldColors = [
    'bg-blue-50 border-blue-200 hover:border-blue-400 text-blue-950',
    'bg-emerald-50 border-emerald-200 hover:border-emerald-400 text-emerald-950',
    'bg-amber-50 border-amber-200 hover:border-amber-400 text-amber-950',
    'bg-purple-50 border-purple-200 hover:border-purple-400 text-purple-950',
    'bg-pink-50 border-pink-200 hover:border-pink-400 text-pink-950',
    'bg-cyan-50 border-cyan-200 hover:border-cyan-400 text-cyan-950',
    'bg-indigo-50 border-indigo-200 hover:border-indigo-400 text-indigo-950',
    'bg-rose-50 border-rose-200 hover:border-rose-400 text-rose-950'
  ];

  const getColorForKey = (key) => {
    if (key === 'document_type' && !record.document_type) {
      return 'bg-red-50 border-red-200 hover:border-red-400 text-red-950';
    }
    if (key === 'zeyil' && record.document_type === 'Zeyil' && !record.zeyil_type) {
      return 'bg-red-50 border-red-200 hover:border-red-400 text-red-950';
    }
    if (!key) return fieldColors[0];
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = key.charCodeAt(i) + ((hash << 5) - hash);
    }
    return fieldColors[Math.abs(hash) % fieldColors.length];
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
              onChange={e => setFieldValues(prev => ({...prev, [key]: e.target.value}))}
              className="h-7 text-xs bg-white"
              autoFocus
              onKeyDown={e => {
                if (e.key === 'Enter') handleSaveFieldValue(key);
                if (e.key === 'Escape') {
                  setFieldValues(prev => ({...prev, [key]: value}));
                  setEditingField(null);
                }
              }}
            />
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-green-600 hover:text-green-700 hover:bg-green-50" onClick={() => handleSaveFieldValue(key)}>
              <Check className="w-3.5 h-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => {
              setFieldValues(prev => ({...prev, [key]: value}));
              setEditingField(null);
            }}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2 min-h-[20px]">
            <p 
              className={`font-semibold text-sm break-words ${value == null || value === '' ? 'text-muted-foreground/40 italic' : 'text-foreground'}`}
            >
              {value != null && value !== '' ? formatValue(key, value) : 'Veri Yok'}
            </p>
            <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => {
              e.stopPropagation();
              setFieldValues(prev => ({...prev, [key]: value}));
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
    if (standardFieldsToDisplay.length === 0 && otherFieldsToDisplay.length === 0) return null;
    return (
      <div className="pt-2 space-y-6">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Temel Veriler</h3>
            <div className="flex gap-2">
              <Button 
                size="sm" 
                variant="outline" 
                className="h-7 text-xs gap-1.5 text-purple-600 border-purple-200 hover:bg-purple-50"
                onClick={handleReextractAll}
                disabled={isAnalyzing}
              >
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Baştan Çıkar'}
              </Button>
              <Button 
                size="sm" 
                variant="outline" 
                className="h-7 text-xs gap-1.5 text-primary border-primary/20 hover:bg-primary/10"
                onClick={handleAutoAnalyze}
                disabled={isAnalyzing}
              >
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzing ? 'Analiz Ediliyor...' : 'YZ ile Eksikleri Bul'}
              </Button>
              <Button
                size="sm"
                className="h-7 text-xs gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                onClick={handleSaveAll}
              >
                <Check className="w-3.5 h-3.5" />
                Tümünü Kaydet
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {renderField({ key: 'description', label: getFieldLabel('description') })}
            <div className={`p-2.5 border rounded-lg group shadow-sm ${getColorForKey('sirket')}`}>
              <p className="text-[11px] font-semibold opacity-60 mb-1">ŞİRKET</p>
              <p 
                className="font-semibold text-sm cursor-pointer hover:underline underline-offset-4"
                onClick={async () => {
                  if (record.company_id) {
                    const templates = await base44.entities.PolicyTemplate.filter({ company_id: record.company_id });
                    setCompanyTemplates(templates || []);
                    setShowCompanyTemplates(!showCompanyTemplates);
                  }
                }}
                title="Referans şablonları görmek için tıklayın"
              >
                {record.company_name || 'Veri Yok'}
              </p>
              {showCompanyTemplates && companyTemplates.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-200/50 space-y-2">
                  <p className="text-[10px] font-semibold text-slate-600 uppercase">Kayıtlı Referans Şablonlar</p>
                  <div className="space-y-1.5">
                    {companyTemplates.map(template => {
                      const hasDocumentType = Boolean(template.document_type);
                      const hasZeyilType = template.document_type === 'Zeyil' ? Boolean(template.zeyil_type) : true;
                      const isComplete = hasDocumentType && hasZeyilType;

                      return (
                        <div
                          key={template.id}
                          className={`text-[11px] p-2 rounded cursor-pointer transition-colors border-2 ${isComplete ? 'bg-green-100 border-green-500 text-green-900 hover:bg-green-200' : 'bg-red-100 border-red-500 text-red-900 hover:bg-red-200'}`}
                          onClick={() => setOpenTemplateRecord(template)}
                          title="Şablonu düzenle"
                        >
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${isComplete ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              {template.template_number}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${hasDocumentType ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              Belge Türü: {template.document_type || 'Eksik'}
                            </span>
                            {template.document_type === 'Zeyil' && (
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${template.zeyil_type ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                Zeyil Türü: {template.zeyil_type || 'Eksik'}
                              </span>
                            )}
                          </div>
                          <div className="truncate font-medium" title={template.policy_type_name}>{template.policy_type_name}</div>
                          {template.extracted_data?.description && (
                            <div className={`text-[10px] mt-0.5 truncate ${isComplete ? 'text-green-700' : 'text-red-700'}`} title={template.extracted_data.description}>
                              {template.extracted_data.description}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {companyTemplates.length === 0 && (
                    <p className="text-[10px] text-slate-500 italic">Bu şirket için kayıtlı referans şablon yok</p>
                  )}
                </div>
              )}
            </div>
            
            <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('anatur')}`}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-semibold opacity-60">ANA TÜR</p>
                <Button variant="ghost" size="sm" onClick={() => setShowNewTypeForm(true)} className="h-5 text-[10px] text-primary -my-1 -mr-1 px-2">
                  + Yeni Tanımla
                </Button>
              </div>
              <Select
                value={getDerivedPolicyTypeId(record) || 'none'}
                disabled={isUpdatingType}
                onValueChange={async (val) => {
                  setIsUpdatingType(true);
                  try {
                    let typeId = val;
                    let typeName = '';
                    
                    if (val === 'none') {
                      typeId = null;
                      typeName = null;
                    } else if (val.startsWith('new:')) {
                      const newName = val.replace('new:', '');
                      const newType = await base44.entities.PolicyType.create({
                        name: newName,
                        extraction_fields: STANDARD_EXTRACTION_FIELDS
                      });
                      typeId = newType.id;
                      typeName = newType.name;
                    } else {
                      const selectedType = policyTypes.find(p => p.id === val);
                      typeName = selectedType?.name || null;
                    }

                    await entityAPI.update(record.id, {
                      policy_type_id: typeId,
                      policy_type_name: typeName
                    });
                    setRecord({ ...record, policy_type_id: typeId, policy_type_name: typeName });
                    toast.success('Poliçe türü güncellendi.');
                    if (onRefresh) onRefresh();
                  } catch (e) {
                    toast.error('Güncelleme hatası: ' + e.message);
                  } finally {
                    setIsUpdatingType(false);
                  }
                }}
              >
                <SelectTrigger className="h-7 text-xs w-full bg-secondary border-transparent hover:bg-secondary/80">
                  <SelectValue placeholder="Tür Seçin" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Yok</SelectItem>
                  {uniqueTypeNames.filter(name => String(name).trim().toLocaleLowerCase('tr-TR') !== 'yok' && String(name).trim().toLocaleLowerCase('tr-TR') !== 'none').map(name => {
                   const existingPt = policyTypes.find(pt => pt.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
                   const value = existingPt ? existingPt.id : `new:${name}`;
                    return (
                      <SelectItem key={value} value={value}>
                        {name}
                      </SelectItem>
                    );
                  })}
                   
                   {getDerivedPolicyTypeId(record) && !uniqueTypeNames.some(name => {
                     const existingPt = policyTypes.find(pt => pt.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
                     return existingPt && existingPt.id === getDerivedPolicyTypeId(record);
                   }) && (
                     <>
                       <div className="px-2 py-1.5 text-xs font-semibold text-red-500/70 mt-2 border-t">Geçersiz/Uzun Türler</div>
                       {policyTypes.filter(pt => pt.id === getDerivedPolicyTypeId(record)).map(pt => (
                         <SelectItem key={pt.id} value={pt.id} className="text-muted-foreground line-through">{pt.name}</SelectItem>
                       ))}
                     </>
                   )}
                   </SelectContent>
                   </Select>
                   </div>

                   <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('document_type')}`}>
                   <div className="flex items-center justify-between mb-1">
                   <p className="text-[11px] font-semibold opacity-60">BELGE TÜRÜ</p>
                   </div>
                   <Select
                   value={record.document_type || getDerivedDocumentType(record) || 'none'}
                   disabled={savingZeyil}
                   onValueChange={async (val) => {
                   setSavingZeyil(true);
                   try {
                   const newDocumentType = val === 'none' ? null : val;
                   const shouldClearZeyil = newDocumentType !== 'Zeyil';
                   const nextZeyilType = shouldClearZeyil ? null : record.zeyil_type;
                   const currentExtractedValue = String(record.extracted_data?.police_zeyil_adi || '').trim();
                   const newData = {
                     ...record.extracted_data,
                     police_zeyil_adi: newDocumentType === 'Zeyil'
                       ? (nextZeyilType || (currentExtractedValue && currentExtractedValue.toLocaleLowerCase('tr-TR') !== 'poliçe' ? currentExtractedValue : ''))
                       : (newDocumentType === 'Poliçe' ? 'Poliçe' : '')
                   };
                   await entityAPI.update(record.id, {
                     extracted_data: newData,
                     document_type: newDocumentType,
                     zeyil_type: nextZeyilType
                   });
                   setRecord(prev => ({ ...prev, extracted_data: newData, document_type: newDocumentType, zeyil_type: nextZeyilType }));
                   setFieldValues(prev => ({ ...prev, police_zeyil_adi: newData.police_zeyil_adi }));
                   toast.success('Belge türü güncellendi');
                   if (onRefresh) onRefresh();
                   } catch (e) {
                   const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
                   } finally {
                   setSavingZeyil(false);
                   }
                   }}
                   >
                   <SelectTrigger className="h-7 text-xs w-full bg-secondary border-transparent hover:bg-secondary/80">
                   <SelectValue placeholder="Seçiniz..." />
                   </SelectTrigger>
                   <SelectContent>
                   <SelectItem value="none">(Boş)</SelectItem>
                   <SelectItem value="Poliçe">Poliçe</SelectItem>
                   <SelectItem value="Zeyil">Zeyil</SelectItem>
                   </SelectContent>
                   </Select>
                   </div>

                   {(record.document_type || getDerivedDocumentType(record)) === 'Zeyil' && (
                   <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('zeyil')}`}>
                   <div className="flex items-center justify-between mb-1">
                   <p className="text-[11px] font-semibold opacity-60">ZEYİL TÜRÜ</p>
                   </div>
                   <Select
                   value={record.zeyil_type || 'none'}
                   disabled={savingZeyil}
                   onValueChange={async (val) => {
                   setSavingZeyil(true);
                   try {
                     const newValue = val === 'none' ? null : val;
                     const newDocumentType = newValue ? 'Zeyil' : 'Poliçe';
                     const newData = { ...record.extracted_data, police_zeyil_adi: newValue || 'Poliçe' };
                     await entityAPI.update(record.id, { extracted_data: newData, document_type: newDocumentType, zeyil_type: newValue });
                     setRecord(prev => ({ ...prev, extracted_data: newData, document_type: newDocumentType, zeyil_type: newValue }));
                     setFieldValues(prev => ({ ...prev, police_zeyil_adi: newData.police_zeyil_adi }));
                     toast.success('Zeyil türü güncellendi');
                     if (onRefresh) onRefresh();
                   } catch (e) {
                     const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
                   } finally {
                     setSavingZeyil(false);
                   }
                   }}
                   >
                   <SelectTrigger className="h-7 text-xs w-full bg-secondary border-transparent hover:bg-secondary/80">
                   <SelectValue placeholder="Seçiniz..." />
                   </SelectTrigger>
                   <SelectContent>
                   <SelectItem value="none">(Boş)</SelectItem>
                   {zeyilTypes.map(zt => (
                     <SelectItem key={zt} value={zt}>{zt}</SelectItem>
                   ))}
                   </SelectContent>
                   </Select>
                   </div>
                   )}

                   {standardFieldsToDisplay.map(renderField)}
          </div>
        </div>

        {otherFieldsToDisplay.length > 0 && (
          <div>
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide mb-3">Ekstra Veriler</h3>
            <div className="grid grid-cols-1 gap-2">
              {otherFieldsToDisplay.map(field => renderField({ ...field, applyColor: false }))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const getDerivedPolicyTypeId = (sourceRecord) => {
    if (sourceRecord?.policy_type_id) return sourceRecord.policy_type_id;
    const normalizedPolicyTypeName = String(sourceRecord?.policy_type_name || '').trim().toLocaleLowerCase('tr-TR');
    if (!normalizedPolicyTypeName) return null;
    const matchedPolicyType = policyTypes.find((item) => String(item.name || '').trim().toLocaleLowerCase('tr-TR') === normalizedPolicyTypeName);
    return matchedPolicyType?.id || null;
  };

  const [showPdf, setShowPdf] = useState(!initialRecord.policy_type_id);

  const handleCreateType = async () => {
    const finalTypeName = selectedTypeName === 'new' ? newTypeName.trim() : selectedTypeName;
    if (!finalTypeName) {
      toast.error('Lütfen poliçe türü seçin veya adını girin');
      return;
    }
    
    setIsCreatingType(true);
    try {
      let typeToAssign = policyTypes.find(pt => pt.name === finalTypeName);
      
      if (!typeToAssign) {
        typeToAssign = await base44.entities.PolicyType.create({
          name: finalTypeName,
          extraction_fields: STANDARD_EXTRACTION_FIELDS
        });
      }

      const updatePayload = {
        policy_type_id: typeToAssign.id,
        policy_type_name: typeToAssign.name,
        document_type: record.document_type || (String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : record.document_type),
        zeyil_type: record.zeyil_type || null
      };
      if (!isTemplateMode) updatePayload.extraction_status = 'pending';
      await entityAPI.update(record.id, updatePayload);

      toast.success('Tür başarıyla oluşturuldu ve atandı. Veri çıkarımı arka planda başlatılacak.');
      if (onRefresh) onRefresh();
      onClose();

    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setIsCreatingType(false);
    }
  };

  return (
    <>
    {openTemplateRecord && (
      <PolicyDetailModal
        record={openTemplateRecord}
        policyTypes={policyTypes}
        companies={companies}
        typeGroups={typeGroups}
        globalMainTypes={globalMainTypes}
        isTemplateMode={true}
        onClose={() => setOpenTemplateRecord(null)}
        onRefresh={onRefresh}
      />
    )}
    <Dialog open onOpenChange={onClose}>
      <DialogContent className={showPdf ? "max-w-[98vw] w-[98vw] max-h-[98vh] h-[98vh] flex flex-col overflow-hidden p-4" : "max-w-5xl max-h-[95vh] overflow-y-auto"}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />
              {isTemplateMode ? 'Şablon Detayı' : 'Poliçe Detayı'}
              {isTemplateMode && (
                <Badge variant="secondary" className="bg-amber-100 text-amber-700 ml-2 gap-1 border-amber-200">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Referans Şablon {record.template_number ? `(${record.template_number})` : ''}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 pr-12 pt-1">
              {!isTemplateMode && (
                <Button 
                  variant="outline"
                  size="sm" 
                  onClick={handleToggleTemplate} 
                  disabled={isTogglingTemplate || !record.policy_type_id}
                  className="text-xs gap-1.5"
                  title="Aynı türdeki diğer poliçeler analiz edilirken bu poliçedeki veriler örnek alınır"
                >
                  <Star className="w-3.5 h-3.5" />
                  Onayla ve Referans Yap
                </Button>
              )}
              {record.file_url && (
                <Button variant="outline" size="sm" onClick={() => setShowPdf(v => !v)} className="text-xs">
                  {showPdf ? 'PDF\'i Gizle' : 'PDF\'i Göster'}
                </Button>
              )}
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className={showPdf ? "flex gap-4 overflow-hidden flex-1 min-h-0" : "space-y-5"}>
          {showPdf && (
            <div className="flex-1 min-w-0 h-full relative space-y-2">
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span>PDF içinden yazı kopyalamak için önce sayfa içine tıklayıp sonra metni seçin.</span>
                  <a
                    href={record.template_file_url || record.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Yeni sekmede aç
                  </a>
                </div>
                <Input
                  value={pdfSearchText}
                  onChange={(e) => setPdfSearchText(e.target.value)}
                  placeholder="PDF içinde ara..."
                  className="h-9 bg-background text-sm"
                />
              </div>
              <iframe
                src={`${record.template_file_url || record.file_url}${pdfSearchText ? `#search=${encodeURIComponent(pdfSearchText)}` : ''}`}
                className="w-full h-full rounded-lg border border-border bg-white"
                title="Poliçe PDF"
              />
            </div>
          )}
          <div className={showPdf ? "w-96 shrink-0 overflow-y-auto space-y-5 pr-1" : "space-y-5"}>
          {showNewTypeForm ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-4 shadow-sm">
              <div>
                <h3 className="text-amber-800 font-semibold text-sm flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  Ana Tür Tanımlanmamış
                </h3>
                <p className="text-xs text-amber-700/90 mt-1.5 leading-relaxed">
                  Lütfen {showPdf ? 'yandaki' : 'aşağıdaki'} PDF'i inceleyerek bu belgenin şirketini ve türünü tanımlayın. Sistem gelecekte bu türü otomatik tanıyacaktır.
                </p>
              </div>

              {/* Extracted Data */}
              {renderEditableFields()}

              <div className="space-y-3 pt-2">
                <div className="pt-3 flex gap-2">
                  <Button 
                    className="flex-1 bg-amber-600 hover:bg-amber-700 text-white" 
                    onClick={handleCreateType} 
                    disabled={isCreatingType}
                  >
                    {isCreatingType ? 'Kaydediliyor...' : 'Kaydet ve Analiz Et'}
                  </Button>
                  {initialRecord.policy_type_id && (
                    <Button 
                      variant="outline" 
                      onClick={() => setShowNewTypeForm(false)} 
                      disabled={isCreatingType}
                      className="bg-white hover:bg-amber-100 hover:text-amber-900 border-amber-200"
                    >
                      İptal
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
          <div className="space-y-5">
          {/* Meta */}
          {!isTemplateMode && (
            <div className="grid grid-cols-2 gap-3 p-4 bg-muted/40 rounded-xl">
              <div>
                <p className="text-xs text-muted-foreground">Şube</p>
                <p className="font-medium mt-0.5">{record.branch_name || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Durum</p>
                <p className="font-medium mt-0.5 capitalize">{record.extraction_status}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Dosya</p>
                <p className="font-medium mt-0.5 text-sm truncate" title={record.file_name}>{record.file_name || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Yükleme Tarihi</p>
                <p className="font-medium mt-0.5">{formatDateTR(record.created_date)}</p>
              </div>
            </div>
          )}

          {/* Error */}
          {!isTemplateMode && record.extraction_error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <strong>Hata:</strong> {record.extraction_error}
            </div>
          )}

          {/* Extracted Data */}
          {renderEditableFields()}

          {(record.document_type || getDerivedDocumentType(record)) === 'Zeyil' && (
            <div className="grid grid-cols-1 gap-2">
              <div className={`p-2.5 border rounded-lg shadow-sm ${getColorForKey('zeyil_type')}`}>
                <p className="text-[11px] font-semibold opacity-60 mb-1">ZEYİL TÜRÜ</p>
                <p className="font-semibold text-sm">{record.zeyil_type || 'Veri Yok'}</p>
              </div>
            </div>
          )}

          {/* AI Custom Prompt Area */}
          <div className="p-4 bg-purple-50/50 border border-purple-100 rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-purple-800">
              <BrainCircuit className="w-4 h-4" />
              <h3 className="font-semibold text-sm">Yapay Zekaya Özel Not</h3>
            </div>
            <p className="text-xs text-purple-700/80 leading-relaxed">
              Bu poliçe/şablon okunurken yapay zekanın dikkat etmesi gereken ek bilgileri buraya yazabilirsiniz. 
              (Örn: "Prim tutarını sayfa sonundaki KDV dahil toplam rakamından al", "Tarih bilgisi belgenin sağ üstündedir")
            </p>
            <div className="flex flex-col gap-2">
              <Textarea 
                value={aiPrompt}
                onChange={e => setAiPrompt(e.target.value)}
                placeholder="Yapay zeka için özel talimat..."
                className="text-xs min-h-[80px] bg-white border-purple-200 resize-y"
              />
              <div className="flex justify-end">
                <Button 
                  size="sm" 
                  variant="outline"
                  onClick={handleSaveAiPrompt} 
                  disabled={savingPrompt || aiPrompt === (record.ai_prompt || '')}
                  className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white border-transparent"
                >
                  {savingPrompt ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Check className="w-3 h-3 mr-1" />}
                  Kaydet
                </Button>
              </div>
            </div>
          </div>

          {/* PDF Link */}
          {record.file_url && (
            <Button variant="outline" size="sm" asChild>
              <a href={record.file_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2">
                <ExternalLink className="w-4 h-4" />
                Yeni Sekmede Aç
              </a>
            </Button>
          )}
          </div>
          )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}