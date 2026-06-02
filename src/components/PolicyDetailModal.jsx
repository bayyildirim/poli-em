import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { FileText, ExternalLink, Pencil, Check, X, AlertCircle, Loader2, RefreshCw, Wand2, Star, BrainCircuit, Shield, AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';
import AiInsightsPanel from '@/components/AiInsightsPanel';

const ZEYIL_CATEGORIES = {
  plus: { label: 'Artı Primli', description: 'Prim tahakkuk eden zeyiller' },
  minus: { label: 'Eksi Primli', description: 'İade veya iptal zeyilleri' },
  zero: { label: 'Pirimsiz', description: 'Prim etkisi olmayan zeyiller' }
};

const ZEYIL_OPTIONS = {
    plus: { label: 'Artı Primli', canonical_names: {} },
    minus: { label: 'Eksi Primli', canonical_names: {} },
    zero: { label: 'Pirimsiz', canonical_names: {} },
};

const HIGHLIGHT_KEYS = new Set(['muafiyet', 'muafi̇yet', 'muafiyetler', 'ozel_sartlar', 'özel_şartlar', 'özel_sartlar', 'teminatlar', 'teminat', 'teminat_bilgileri']);

const SPECIAL_GROUPS = [
  { id: 'muafiyet', label: 'Muafiyet', icon: AlertTriangle, keys: new Set(['muafiyet', 'muafi̇yet', 'muafiyetler']) },
  { id: 'ozel_sartlar', label: 'Özel Şartlar', icon: FileText, keys: new Set(['ozel_sartlar', 'özel_şartlar', 'özel_sartlar']) },
  { id: 'teminatlar', label: 'Teminatlar', icon: Shield, keys: new Set(['teminatlar', 'teminat', 'teminat_bilgileri']) },
];

const DUPLICATE_GROUPS = [
  ['adi_soyadi', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı', 'ad_soyad', 'adı_soyadı'],
  ['plaka', 'arac_plaka', 'araç_plaka'],
  ['brüt_prim', 'brut_prim', 'prim', 'prim_tutarı'],
  ['police_no', 'policeno', 'poli̇çe_no', 'yenileme_no', 'ürün_no', 'urun_no'],
  ['muafiyet', 'muafi̇yet', 'muafiyetler'],
  ['ozel_sartlar', 'özel_şartlar', 'özel_sartlar'],
  ['teminatlar', 'teminat', 'teminat_bilgileri'],
  ['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi'],
  ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi'],
];

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Bu belge normal bir poliçe mi, yoksa zeyilname/ek belge mi?', is_required: false },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Poliçenin tanzim/düzenlenme tarihi', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Poliçenin başlangıç tarihi', is_required: false },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Poliçe numarası', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Zeyilname numarası', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'Para birimi kodu', is_required: true },
  { key: 'kur', label: 'KUR', type: 'number', extraction_hint: 'Döviz kuru', is_required: true }
];

export default function PolicyDetailModal({ record: initialRecord, policyTypes, companies = [], typeGroups = {}, globalMainTypes = [], isTemplateMode = false, hideEditableFields = false, onClose, onRefresh }) {
  const entityAPI = isTemplateMode ? base44.entities.PolicyTemplate : base44.entities.PolicyRecord;
  const [record, setRecord] = useState(initialRecord);
  const [isUpdatingType, setIsUpdatingType] = useState(false);
  const [editingZeyil, setEditingZeyil] = useState(false);
  const [zeyilValue, setZeyilValue] = useState(record.zeyil_type || '');
  const [expandedZeyilCategory, setExpandedZeyilCategory] = useState(null);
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
  const [pdfSearchText, setPdfSearchText] = useState('');
  const [pdfSearchKey, setPdfSearchKey] = useState(0);
  const [zeyilTypes, setZeyilTypes] = useState(ZEYIL_OPTIONS);
  const [addingZeyilDef, setAddingZeyilDef] = useState(false);
  const [editingNewZeyilDef, setEditingNewZeyilDef] = useState(false);
  const [newZeyilDefName, setNewZeyilDefName] = useState('');
  const [matchingZeyilAi, setMatchingZeyilAi] = useState(false);
  const pdfPaneRef = useRef(null);

  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [newTemplateNumber, setNewTemplateNumber] = useState('');
  const [availableTemplates, setAvailableTemplates] = useState([]);
  const [isRenaming, setIsRenaming] = useState(false);

  const openRenameDialog = async () => {
    setNewTemplateNumber(record.template_number || '');
    setShowRenameDialog(true);
    try {
      const templates = await base44.entities.PolicyTemplate.filter({ company_id: record.company_id }, null, 500);
      setAvailableTemplates(templates.filter(t => t.id !== record.id));
    } catch (e) {
      console.error(e);
    }
  };

  const executeRename = async () => {
    if (!newTemplateNumber || newTemplateNumber.trim() === record.template_number) {
      setShowRenameDialog(false);
      return;
    }
    setIsRenaming(true);
    try {
      const res = await base44.functions.invoke('renameTemplateNumber', { 
        template_id: record.id, 
        old_number: record.template_number, 
        new_number: newTemplateNumber.trim(),
        merge_if_exists: true
      });
      if (res.data?.error) throw new Error(res.data.error);
      
      toast.success(`Şablon güncellendi ve ${res.data.updated_records || 0} poliçe buna aktarıldı`);
      setRecord(prev => ({ ...prev, template_number: res.data.new_number }));
      if (onRefresh) onRefresh();
      setShowRenameDialog(false);
      if (res.data.merged) {
        onClose();
      }
    } catch (e) {
      toast.error(`Hata: ${e?.response?.data?.error || e.message}`);
    } finally {
      setIsRenaming(false);
    }
  };

  const handleSearchInPdf = (text) => {
    setPdfSearchText(text);
    setPdfSearchKey(prev => prev + 1);
    // Mobilde PDF paneli üstte yer alır; tıklayınca PDF'e otomatik kaydır
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
      setTimeout(() => {
        pdfPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
    }
  };

  const pdfUrl = record?.template_file_url || record?.file_url || '';
  const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  
  // Masaüstünde tarayıcının kendi native PDF okuyucusunu kullan (çok daha yüksek kalite ve performans)
  // Mobilde ise Apple/iOS kısıtlamalarından dolayı tüm sayfaları görebilmek için PDF.js kullan
  const pdfViewerUrl = pdfUrl
    ? (isMobile 
        ? `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(pdfUrl)}`
        : pdfUrl)
    : '';

  const currentRecordId = record?.id;
  const currentRecordFileUrl = record?.template_file_url || record?.file_url;
  const canPersistTemplateChanges = Boolean(record?.id);

  const findLinkedPolicyRecord = async () => {
    if (!isTemplateMode || !record?.company_id) return null;
    const matches = await base44.entities.PolicyRecord.filter({ company_id: record.company_id }, '-updated_date', 500);
    const templateDescription = normalizeText(record?.extracted_data?.description);
    const templatePolicyNo = normalizeText(record?.extracted_data?.police_no);
    const templatePlate = normalizeText(record?.extracted_data?.plaka || record?.extracted_data?.arac_plaka);

    const scoredMatches = (matches || []).map((item) => {
      const itemDescription = normalizeText(item?.extracted_data?.description);
      const itemPolicyNo = normalizeText(item?.extracted_data?.police_no);
      const itemPlate = normalizeText(item?.extracted_data?.plaka || item?.extracted_data?.arac_plaka);
      let score = 0;

      if (templateDescription && itemDescription) {
        if (itemDescription === templateDescription) score += 100;
        else if (itemDescription.includes(templateDescription) || templateDescription.includes(itemDescription)) score += 60;

        const templateWords = templateDescription.match(/[a-z0-9]+/g) || [];
        const itemWords = new Set(itemDescription.match(/[a-z0-9]+/g) || []);
        const commonWords = templateWords.filter(word => word.length > 3 && itemWords.has(word)).length;
        score += commonWords * 8;
      }

      if (templatePolicyNo && itemPolicyNo && itemPolicyNo === templatePolicyNo) score += 120;
      if (templatePlate && itemPlate && itemPlate === templatePlate) score += 90;

      return { item, score };
    }).sort((a, b) => b.score - a.score);

    return scoredMatches[0]?.score >= 24 ? scoredMatches[0].item : null;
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

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const user = await base44.auth.me();
        if (!user) return;
        const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
        for (const setting of settings) {
          if (setting.zeyil_type_groups) {
            const parsedGroups = JSON.parse(setting.zeyil_type_groups);
            // Yeni yapı: { plus: { label, canonical_names: {} }, minus: {...}, zero: {...} }
            if (parsedGroups.plus || parsedGroups.minus || parsedGroups.zero) {
              setZeyilTypes(parsedGroups);
            } else {
              // Eski yapıdan dönüşüm
              const converted = {
                plus: { label: 'Artı Primli', canonical_names: {} },
                minus: { label: 'Eksi Primli', canonical_names: {} },
                zero: { label: 'Pirimsiz', canonical_names: {} }
              };
              Object.entries(parsedGroups).forEach(([key, aliases]) => {
                if (['plus', 'minus', 'zero'].includes(key)) {
                  converted[key] = { label: ZEYIL_CATEGORIES[key]?.label || key, canonical_names: aliases.reduce((acc, a) => ({ ...acc, [a]: [] }), {}) };
                } else {
                  converted.plus.canonical_names[key] = Array.isArray(aliases) ? aliases : [];
                }
              });
              setZeyilTypes(converted);
            }
            return;
          }
        }
      } catch (e) {}
    };
    fetchSettings();
  }, []);

  // Zeyil olup türü tanımlı listede olmayan kayıtları "zeyil tanımı bekleyenler" (pending_template) durumuna al
  useEffect(() => {
    if (isTemplateMode || !record?.id) return;
    if (!zeyilTypes || typeof zeyilTypes !== 'object' || Object.keys(zeyilTypes).length === 0) return;
    const docType = record.document_type || getDerivedDocumentType(record);
    if (docType !== 'Zeyil') return;
    const currentZt = record.zeyil_type || getDerivedZeyilType(record);
    if (!currentZt) return;
    // zeyilTypes is an object like { plus: {...}, minus: {...}, zero: {...} }
    const isDefined = Object.keys(zeyilTypes).some(k => normalizeText(k) === normalizeText(currentZt))
      || Object.values(zeyilTypes).some((data) => {
          const canonicals = data?.canonical_names || {};
          return Object.keys(canonicals).some(c => normalizeText(c) === normalizeText(currentZt))
            || Object.values(canonicals).some((aliases) => (aliases || []).some((a) => normalizeText(a) === normalizeText(currentZt)));
        });
    if (isDefined || record.extraction_status === 'pending_template') return;
    entityAPI.update(record.id, { extraction_status: 'pending_template' })
      .then(() => {
        setRecord(prev => ({ ...prev, extraction_status: 'pending_template' }));
        if (onRefresh) onRefresh();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zeyilTypes, record.id]);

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

      return `${day}-${month}-${year} ${hour}:${minute}`;
    } catch {
      return '-';
    }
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

  const getDerivedPolicyTypeId = (sourceRecord) => {
    if (sourceRecord?.policy_type_id) return sourceRecord.policy_type_id;
    const normalizedPolicyTypeName = String(sourceRecord?.policy_type_name || '').trim().toLocaleLowerCase('tr-TR');
    if (!normalizedPolicyTypeName) return null;
    const matchedPolicyType = policyTypes.find((item) => {
      const itemCategory = String(item.main_category || '').trim().toLocaleLowerCase('tr-TR');
      return itemCategory === normalizedPolicyTypeName;
    });
    return matchedPolicyType?.id || null;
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

      if (!record.document_type) {
        toast.error('Belge türü (Poliçe/Zeyil) seçilmeden referans şablon kaydedilemez.');
        setIsTogglingTemplate(false);
        return;
      }

      // Zeyil belgelerinde zeyil_type zorunlu
      if (record.document_type === 'Zeyil' && !record.zeyil_type) {
        toast.error('Zeyil belgelerde Zeyil Türü seçilmeden referans şablon oluşturulamaz. Lütfen önce Zeyil Türü alanını doldurun.');
        setIsTogglingTemplate(false);
        return;
      }

      // Ana tür zorunlu
      if (!record.policy_type_id) {
        toast.error('Ana tür seçilmeden referans şablon kaydedilemez. Lütfen Ana Tür alanını doldurun.');
        setIsTogglingTemplate(false);
        return;
      }

      // Şirket zorunlu
      if (!record.company_id) {
        toast.error('Şirket bilgisi olmadan referans şablon kaydedilemez.');
        setIsTogglingTemplate(false);
        return;
      }

      const existingTemplates = await base44.entities.PolicyTemplate.filter({ company_id: record.company_id });
      const docType = record.document_type || (String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : 'Zeyil');
      const isZeyil = docType === 'Zeyil';

      const matchingTemplates = existingTemplates.filter(t => {
        const tDocType = t.document_type || (String(t.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : 'Zeyil');
        return normalizeText(t.extracted_data?.description) === normalizeText(desc) && tDocType === docType;
      });

      if (matchingTemplates.length > 0) {
        const existingTmpl = matchingTemplates[0];
        if (window.confirm(`Bu şirket, açıklama ve belge türü için zaten onaylı bir referans şablon mevcut (${existingTmpl.template_number}). Bu poliçeyi o şablona bağlamak ister misiniz?`)) {
          if (!isTemplateMode) {
            await entityAPI.update(record.id, {
              used_template_number: existingTmpl.template_number,
              extraction_status: 'completed',
              extraction_error: null
            });
            setRecord(prev => ({
              ...prev,
              used_template_number: existingTmpl.template_number,
              extraction_status: 'completed',
              extraction_error: null
            }));
            toast.success(`Poliçe başarıyla ${existingTmpl.template_number} şablonuna bağlandı.`);
            if (onRefresh) onRefresh();
          }
        }
        setIsTogglingTemplate(false);
        return;
      }

      const normalizePrefix = (companyId, companyName, isZeyilValue, policyTypeName) => {
        let basePrefix = 'SBL';
        const companyObj = companies.find(c => c.id === companyId);
        
        if (companyObj?.code) {
          let str = String(companyObj.code).toLocaleUpperCase('tr-TR');
          str = str.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
          basePrefix = str.replace(/[^A-Z0-9]/g, '');
        } else if (companyName) {
          let str = String(companyName).toLocaleUpperCase('tr-TR');
          str = str.replace(/SİGORTA/g, '').replace(/ANONİM/g, '').replace(/ŞİRKETİ/g, '').replace(/A\.Ş\./g, '').replace(/ AŞ/g, '').trim();
          str = str.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
          const firstWord = str.split(' ')[0].replace(/[^A-Z0-9]/g, '');
          basePrefix = firstWord.substring(0, 10) || 'SBL';
        }

        let typePrefix = '';
        if (policyTypeName) {
          let typeStr = String(policyTypeName).toLocaleUpperCase('tr-TR');
          typeStr = typeStr.replace(/ SİGORTASI/g, '').replace(/ POLİÇESİ/g, '').trim();
          typeStr = typeStr.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
          typePrefix = typeStr.split(' ')[0].replace(/[^A-Z0-9]/g, '').substring(0, 10);
        }

        basePrefix = basePrefix || 'SBL';
        const parts = [basePrefix];
        if (typePrefix) parts.push(typePrefix);
        if (isZeyilValue) parts.push('ZEYIL');
        
        return parts.join('-');
      };

      const prefix = normalizePrefix(record.company_id, record.company_name, isZeyil, record.policy_type_name);

      const existingNumbers = existingTemplates
        .map(t => t.template_number)
        .filter(n => n && new RegExp(`^${prefix}-\\d+$`).test(n))
        .map(n => parseInt(n.replace(`${prefix}-`, ''), 10));
        
      const maxNum = existingNumbers.length > 0 ? Math.max(...existingNumbers) : 0;
      const newNumber = `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;

      let finalFileUrl = record.template_file_url;
      if (!finalFileUrl) {
        const res = await base44.functions.invoke('saveTemplateFile', { record_id: record.id });
        if (!res.data?.success || !res.data?.template_file_url) {
          throw new Error(res.data?.error || 'Şablon PDF kopyası oluşturulamadı');
        }
        finalFileUrl = res.data.template_file_url;
        await base44.entities.PolicyRecord.update(record.id, { template_file_url: finalFileUrl });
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
        ai_prompt: record.ai_prompt,
        prim_sign: record.prim_sign || ((record.document_type || (String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : null)) === 'Poliçe' ? 'plus' : null)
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

      try {
        const blockedRecords = await base44.entities.PolicyRecord.filter({ company_id: record.company_id, extraction_status: 'pending_template' });
        for (const blocked of blockedRecords) {
          if (blocked.id !== record.id) {
            await base44.entities.PolicyRecord.update(blocked.id, {
              extraction_status: 'pending',
              extraction_error: null
            });
          }
        }
      } catch (e) {
        console.error('Blocked records could not be resumed', e);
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
      if (!isTemplateMode || (isTemplateMode && currentRecordId === record.id)) {
        await entityAPI.update(record.id, { extraction_status: 'processing' });
      }
      if (onRefresh) await onRefresh();

      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }

      const targetRecord = isTemplateMode ? await findLinkedPolicyRecord() : record;
      const targetRecordId = targetRecord?.id || currentRecordId;
      const targetFileUrl = targetRecord?.file_url || currentRecordFileUrl;
      const templateUsesLinkedRecord = isTemplateMode && Boolean(targetRecord?.id && targetRecord.id !== currentRecordId);

      const enhancedPrompt = aiPrompt.trim() || `Zeyil primini belirlerken dikkat et: Net Prim = 0.00 ise "Pirimsiz", negatif ise "Eksi Primli", pozitif ise "Artı Primli" olarak kategorize et.`;

      const res = await base44.functions.invoke('extractPdfData', {
        record_id: targetRecordId,
        file_url: targetFileUrl,
        force_extract: false,
        ai_prompt: enhancedPrompt,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

      const refreshedTargetRecord = isTemplateMode && targetRecordId && targetRecord?.id
        ? (await base44.entities.PolicyRecord.filter({ id: targetRecordId }, null, 1))[0] || targetRecord
        : targetRecord;

      if (res.data?.success || res.data?.skipped) {
        // Zeyil belgesi ise zeyil kategorisini (plus/minus/zero) otomatik belirle
        const VALID_ZEYIL_CATS = ['plus', 'minus', 'zero'];
        const freshRecord = (await entityAPI.filter({ id: currentRecordId }, null, 1))?.[0];
        const isZeyilDoc = freshRecord?.document_type === 'Zeyil';
        const needsCategory = isZeyilDoc && !VALID_ZEYIL_CATS.includes(freshRecord?.zeyil_type);
        if (needsCategory) {
          try {
            const detectRes = await base44.functions.invoke('autoDetectZeyilCategory', { record_id: currentRecordId });
            if (detectRes.data?.success) toast.success(`Zeyil kategorisi: ${detectRes.data.new}`);
          } catch (e) { console.error('Zeyil category detection failed:', e); }
        }

        if (onRefresh) await onRefresh();
        const updatedRecords = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updatedRecords && updatedRecords.length > 0 && (!templateUsesLinkedRecord || !isTemplateMode)) {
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
          if (currentRecordId === record.id) {
            await entityAPI.update(record.id, {
              policy_type_id: mergedTemplateRecord.policy_type_id,
              policy_type_name: mergedTemplateRecord.policy_type_name,
              document_type: mergedTemplateRecord.document_type,
              zeyil_type: mergedTemplateRecord.zeyil_type,
              extracted_data: mergedTemplateRecord.extracted_data,
              ai_prompt: mergedTemplateRecord.ai_prompt
            });
          }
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
      else if (currentRecordId === record.id) await entityAPI.update(record.id, { extracted_data: preservedData });
      setRecord(prev => ({ ...prev, ...resetPayload, document_type: null, zeyil_type: null }));
      setFieldValues(preservedData);
      setZeyilValue('');
      if (onRefresh) onRefresh();

      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }

      const targetRecord = isTemplateMode ? await findLinkedPolicyRecord() : record;
      const targetRecordId = targetRecord?.id || currentRecordId;
      const targetFileUrl = targetRecord?.file_url || currentRecordFileUrl;
      const templateUsesLinkedRecord = isTemplateMode && Boolean(targetRecord?.id && targetRecord.id !== currentRecordId);

      const enhancedPrompt = aiPrompt.trim() || `Zeyil primini belirlerken dikkat et: Net Prim = 0.00 ise "Pirimsiz", negatif ise "Eksi Primli", pozitif ise "Artı Primli" olarak kategorize et.`;

      const res = await base44.functions.invoke('extractPdfData', {
        record_id: targetRecordId,
        file_url: targetFileUrl,
        force_extract: true,
        force_reextract_all: true,
        ai_prompt: enhancedPrompt,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

      const refreshedTargetRecord = isTemplateMode && targetRecordId && targetRecord?.id
        ? (await base44.entities.PolicyRecord.filter({ id: targetRecordId }, null, 1))[0] || targetRecord
        : targetRecord;

      if (res.data?.success || res.data?.skipped) {
        // Zeyil belgesi ise zeyil kategorisini (plus/minus/zero) otomatik belirle
        const VALID_ZEYIL_CATS2 = ['plus', 'minus', 'zero'];
        const freshRecord2 = (await entityAPI.filter({ id: currentRecordId }, null, 1))?.[0];
        const isZeyilDoc2 = freshRecord2?.document_type === 'Zeyil';
        const needsCategory2 = isZeyilDoc2 && !VALID_ZEYIL_CATS2.includes(freshRecord2?.zeyil_type);
        if (needsCategory2) {
          try {
            const detectRes2 = await base44.functions.invoke('autoDetectZeyilCategory', { record_id: currentRecordId });
            if (detectRes2.data?.success) toast.success(`Zeyil kategorisi: ${detectRes2.data.new}`);
          } catch (e) { console.error('Zeyil category detection failed:', e); }
        }

        if (onRefresh) await onRefresh();
        const updatedRecords = await entityAPI.filter({ id: currentRecordId }, null, 1);
        if (updatedRecords && updatedRecords.length > 0 && (!templateUsesLinkedRecord || !isTemplateMode)) {
          setRecord(updatedRecords[0]);
          setFieldValues(updatedRecords[0].extracted_data || {});
          // Check if data was actually extracted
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
          if (currentRecordId === record.id) {
            await entityAPI.update(record.id, {
              policy_type_id: mergedTemplateRecord.policy_type_id,
              policy_type_name: mergedTemplateRecord.policy_type_name,
              document_type: mergedTemplateRecord.document_type,
              zeyil_type: mergedTemplateRecord.zeyil_type,
              extracted_data: mergedTemplateRecord.extracted_data,
              ai_prompt: mergedTemplateRecord.ai_prompt
            });
          }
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
      setRecord(prev => ({ ...prev, extraction_status: 'failed', extraction_error: errorMessage }));
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveFieldValue = async (key) => {
    const newData = { ...record.extracted_data, [key]: fieldValues[key] };
    // Optimistic update: reflect immediately in UI
    setRecord(prev => ({ ...prev, extracted_data: newData }));
    setEditingField(null);
    try {
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { extracted_data: newData });
      }
      toast.success('Veri güncellendi');
      if (onRefresh) onRefresh();
    } catch (e) {
      // Rollback on failure
      setRecord(prev => ({ ...prev, extracted_data: { ...(prev.extracted_data || {}), [key]: record.extracted_data?.[key] } }));
      setFieldValues(prev => ({ ...prev, [key]: record.extracted_data?.[key] }));
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    }
  };

  const handleSaveZeyil = async () => {
    setSavingZeyil(true);
    const newZeyilType = zeyilValue.trim() || null;
    const newDocumentType = newZeyilType ? 'Zeyil' : 'Poliçe';
    const newData = { ...record.extracted_data, police_zeyil_adi: newZeyilType || 'Poliçe' };
    // Optimistic update
    const prevRecord = { ...record };
    setRecord(prev => ({ ...prev, extracted_data: newData, document_type: newDocumentType, zeyil_type: newZeyilType }));
    setEditingZeyil(false);
    try {
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { extracted_data: newData, document_type: newDocumentType, zeyil_type: newZeyilType });
      }
      toast.success('Zeyil güncellendi');
    } catch (e) {
      // Rollback
      setRecord(prevRecord);
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setSavingZeyil(false);
    }
  };

  const handleSaveZeyilCategory = async (category, canonicalName) => {
    setSavingZeyil(true);
    try {
      const newDocumentType = 'Zeyil';
      const newData = { ...record.extracted_data, police_zeyil_adi: canonicalName };
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { extracted_data: newData, document_type: newDocumentType, zeyil_type: category });
      }
      setRecord(prev => ({ ...prev, extracted_data: newData, document_type: newDocumentType, zeyil_type: category }));
      setFieldValues(prev => ({ ...prev, police_zeyil_adi: newData.police_zeyil_adi }));
      toast.success(`Zeyil türü güncellendi: ${ZEYIL_CATEGORIES[category]?.label} / ${canonicalName}`);
      
      if (onRefresh) onRefresh();
    } catch (e) {
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setSavingZeyil(false);
    }
  };

  const handleAddCurrentZeyilToDefinitions = async (overrideName) => {
    const currentZt = (overrideName ?? (record.zeyil_type || getDerivedZeyilType(record) || '')).trim();
    if (!currentZt) {
      toast.error('Eklenecek bir zeyil türü bulunamadı.');
      return;
    }
    setAddingZeyilDef(true);
    try {
      const user = await base44.auth.me();
      if (!user) throw new Error('Oturum bulunamadı');
      const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
      let target = settings.find(s => s.zeyil_type_groups) || settings.find(s => s.page === 'policies') || settings[0];

      let groups = {};
      if (target?.zeyil_type_groups) {
        try { groups = JSON.parse(target.zeyil_type_groups) || {}; } catch { groups = {}; }
      }

      const exists = Object.keys(groups).some(k => normalizeText(k) === normalizeText(currentZt))
        || Object.values(groups).some(arr => (arr || []).some(a => normalizeText(a) === normalizeText(currentZt)));
      if (exists) {
        toast.info('Bu zeyil türü zaten tanımlı.');
        setAddingZeyilDef(false);
        return;
      }

      groups[currentZt] = [];
      const payload = { zeyil_type_groups: JSON.stringify(groups) };

      if (target?.id) {
        await base44.entities.UserSettings.update(target.id, payload);
      } else {
        await base44.entities.UserSettings.create({ user_email: user.email, page: 'policies', ...payload });
      }

      setZeyilTypes(Object.keys(groups));

      // İsim düzeltildiyse kaydın zeyil türünü de yeni ada güncelle
      const previousZt = (record.zeyil_type || getDerivedZeyilType(record) || '').trim();
      if (canPersistTemplateChanges && previousZt && normalizeText(previousZt) !== normalizeText(currentZt)) {
        const newData = { ...record.extracted_data, police_zeyil_adi: currentZt };
        await entityAPI.update(record.id, { extracted_data: newData, document_type: 'Zeyil', zeyil_type: currentZt });
        setRecord(prev => ({ ...prev, extracted_data: newData, document_type: 'Zeyil', zeyil_type: currentZt }));
        setFieldValues(prev => ({ ...prev, police_zeyil_adi: currentZt }));
      }

      setEditingNewZeyilDef(false);
      toast.success(`"${currentZt}" zeyil tanımlarına eklendi.`);
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setAddingZeyilDef(false);
    }
  };

  // Tanımsız zeyili mevcut bir tanımlı türe alias (eş anlamlı) olarak ekler ve kaydı o türe bağlar
  const handleMapZeyilToDefined = async (definedType, rawZeyil) => {
    setAddingZeyilDef(true);
    try {
      const user = await base44.auth.me();
      if (!user) throw new Error('Oturum bulunamadı');
      const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
      let target = settings.find(s => s.zeyil_type_groups) || settings.find(s => s.page === 'policies') || settings[0];

      let groups = {};
      if (target?.zeyil_type_groups) {
        try { groups = JSON.parse(target.zeyil_type_groups) || {}; } catch { groups = {}; }
      }

      // Tanımlı türün gerçek anahtarını bul
      const definedKey = Object.keys(groups).find(k => normalizeText(k) === normalizeText(definedType)) || definedType;
      if (!groups[definedKey]) groups[definedKey] = [];
      const aliasExists = groups[definedKey].some(a => normalizeText(a) === normalizeText(rawZeyil))
        || normalizeText(definedKey) === normalizeText(rawZeyil);
      if (!aliasExists) groups[definedKey].push(rawZeyil);

      const payload = { zeyil_type_groups: JSON.stringify(groups) };
      if (target?.id) {
        await base44.entities.UserSettings.update(target.id, payload);
      } else {
        await base44.entities.UserSettings.create({ user_email: user.email, page: 'policies', ...payload });
      }
      setZeyilTypes(Object.keys(groups));

      // Kaydı tanımlı türe bağla — orijinal police_zeyil_adi metnini KORU, sadece zeyil_type'ı set et
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { document_type: 'Zeyil', zeyil_type: definedKey });
        setRecord(prev => ({ ...prev, document_type: 'Zeyil', zeyil_type: definedKey }));
        toast.success(`"${rawZeyil}" → "${definedKey}" olarak eşleştirildi ve bağlandı.`);
        if (onRefresh) onRefresh();
      } else {
        // Şablon kalıcı kaydı kapalıysa sadece arayüzde göster
        setRecord(prev => ({ ...prev, document_type: 'Zeyil', zeyil_type: definedKey }));
        toast.success(`"${rawZeyil}" → "${definedKey}" olarak eşleştirildi (yerel).`);
      }
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setAddingZeyilDef(false);
    }
  };

  // YZ ile tanımsız zeyili mevcut tanımlı türlerden biriyle eşleştirir
  const handleAiMatchZeyil = async () => {
    const rawZeyil = (record.extracted_data?.police_zeyil_adi || '').trim();
    if (!rawZeyil) {
      toast.error('Eşleştirilecek zeyil türü bulunamadı.');
      return;
    }
    if (!zeyilTypes || Object.keys(zeyilTypes).length === 0) {
      toast.error('Tanımlı zeyil kategorisi yok. Önce Zeyil Tanımları sayfasından ekleyin.');
      return;
    }
    setMatchingZeyilAi(true);
    try {
      const docDesc = String(record.extracted_data?.description || '').trim();
      const fileName = String(record.file_name || record.extracted_data?.police_no || '').trim();
      const brutPrim = record.extracted_data?.['brüt_prim'] || record.extracted_data?.['brut_prim'];
      
      // Anahtar kelimelere göre ön kategorizasyon (prim sıfır kontrolü artırılmış)
       const lowerRawZeyil = rawZeyil.toLocaleLowerCase('tr-TR');
       const lowerFileName = fileName.toLocaleLowerCase('tr-TR');
       const lowerDesc = docDesc.toLocaleLowerCase('tr-TR');
       const fullText = `${rawZeyil} ${fileName} ${docDesc}`.toLocaleLowerCase('tr-TR');

       let preCategory = null;

       // Prim sıfır kontrolü: değer 0 veya çok yakın, ya da açık pirimsiz ifadeleri
       const primIsZero = typeof brutPrim === 'number' && brutPrim === 0;
       const hasPirimsizKeyword = fullText.includes('pirimsiz') || fullText.includes('prim yok') || 
                                  fullText.includes('sifir prim') || fullText.includes('0 prim') ||
                                  fullText.includes('prim tutarı : 0') || fullText.includes('brut prim : 0') ||
                                  fullText.includes('bedeı değişiklik bulunmamaktadır');

       if (fullText.includes('iade') || fullText.includes('iptal') || fullText.includes('eksi') || fullText.includes('negatif') || (typeof brutPrim === 'number' && brutPrim < 0)) {
         preCategory = 'minus';
       } else if (primIsZero || hasPirimsizKeyword || fullText.includes('sıfır')) {
         preCategory = 'zero';
       } else if (typeof brutPrim === 'number' && brutPrim > 0) {
         preCategory = 'plus';
       }

      const contextLines = [];
      if (docDesc) contextLines.push(`Poliçe açıklaması: "${docDesc}"`);
      if (fileName) contextLines.push(`Dosya adı: "${fileName}"`);
      if (typeof brutPrim === 'number') contextLines.push(`Brüt Prim: ${brutPrim}`);
      if (preCategory) contextLines.push(`Tarafımızdan ön kategori: ${ZEYIL_CATEGORIES[preCategory]?.label}`);

      // Tüm canonical isimleri listele
      const allCanonicalNames = [];
      Object.entries(zeyilTypes).forEach(([category, data]) => {
        const canonicals = Object.keys(data.canonical_names || {});
        canonicals.forEach(c => {
          allCanonicalNames.push({ category, name: c, aliases: data.canonical_names[c] || [] });
        });
      });

      if (allCanonicalNames.length === 0) {
        toast.error('Hiç canonical zeyil türü tanımlanmamış. Önce ekleyin.');
        return;
      }

      const res = await base44.integrations.Core.InvokeLLM({
        prompt: `Sen Türkçe sigorta zeyilname (poliçe ek belge) türü eşleştirme uzmanısın. 

ÖNEMLİ KURALLAR:
- "İADE", "İptal", "Geri" gibi kelimeler "Eksi Primli/Minus" anlamına geliyor!
- "Pirimsiz", "Prim Yok", "0 Prim", "Bedel Değişiklik Bulunmamaktadır" gibi ifadeler "ZERO" kategorisine aittir!
- "Artı", "Ek Prim", "Ödeme", pozitif sayılar "Plus" kategorisine aittir!

Tanımlı Zeyil Türleri (3 ana kategori):
${allCanonicalNames.map((c, i) => `${i + 1}. ${c.name} (${ZEYIL_CATEGORIES[c.category]?.label}) - Aliaslar: ${c.aliases.join(', ') || 'yok'}`).join('\n')}

Zeyil metni: "${rawZeyil}"
${contextLines.length ? 'Bağlam:\n' + contextLines.join('\n') + '\n' : ''}

Bu metni AÇIKLAMA, DOSYA ADI ve PRİM DEĞERİ (özellikle ZERO için) dikkate alarak yukarıdaki canonical türlerden EN UYGUN olanıyla eşleştir. Eğer hiçbiriyle güvenle eşleşmiyorsa category ve match alanlarını boş bırak.

Sadece JSON döndür.`,
        response_json_schema: {
          type: 'object',
          properties: {
            category: { type: 'string', enum: ['plus', 'minus', 'zero'], description: 'Ana kategori' },
            match: { type: 'string', description: 'Canonical tür adı, ya da boş' },
            confidence: { type: 'number', description: '0-1 arası güven skoru' },
            reason: { type: 'string', description: 'Neden bu kategoriyi seçtiniz (opsiyonel)' }
          }
        }
      });

      const category = res?.category;
      const match = res?.match ? String(res.match).trim() : '';
      const confidence = typeof res?.confidence === 'number' ? res.confidence : 0;
      const matchedCanonical = match && allCanonicalNames.find(c => normalizeText(c.name) === normalizeText(match));

      if (category && matchedCanonical && confidence >= 0.5) {
        const isStrong = confidence >= 0.75;
        const categoryName = ZEYIL_CATEGORIES[category]?.label || category;
        const promptMsg = isStrong
          ? `Yapay zeka bunu eşleştirdi:\n\n"${rawZeyil}"  →  "${categoryName} / ${matchedCanonical.name}"\n\nBu eşleştirmeyi kaydedip kaydı bağlamak ister misiniz?`
          : `Yapay zeka kesin emin değil ama en olası eşleşme:\n\n"${rawZeyil}"  →  "${categoryName} / ${matchedCanonical.name}"\n(güven: %${Math.round(confidence * 100)})\n\nBu eşleştirmeyi kabul edip kaydı bağlamak ister misiniz?`;
        if (window.confirm(promptMsg)) {
          await handleSaveZeyilCategory(category, matchedCanonical.name);
        }
      } else {
        toast.info('Yapay zeka uygun bir eşleşme bulamadı. Lütfen elle seçin.');
      }
    } catch (e) {
      toast.error('Eşleştirme hatası: ' + (e?.response?.data?.error || e.message));
    } finally {
      setMatchingZeyilAi(false);
    }
  };

  const handleSaveAiPrompt = async () => {
    setSavingPrompt(true);
    const valueToSave = aiPrompt.trim() || null;
    const prevPrompt = record.ai_prompt;
    // Optimistic update
    setRecord(prev => ({ ...prev, ai_prompt: valueToSave }));
    try {
      await entityAPI.update(record.id, { ai_prompt: valueToSave });
      toast.success('Yapay zeka notu kaydedildi');
      if (onRefresh) onRefresh();
    } catch (e) {
      // Rollback
      setRecord(prev => ({ ...prev, ai_prompt: prevPrompt }));
      setAiPrompt(prevPrompt || '');
      const errorMessage = e?.response?.data?.error || e.message;
      toast.error('Hata: ' + errorMessage);
    } finally {
      setSavingPrompt(false);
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

      toast.success(isTemplateMode ? 'Referans şablon güncellendi ve tüm değişiklikler kaydedildi' : 'Tüm değişiklikler kaydedildi');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Kayıt hatası: ' + e.message);
    }
  };

  const policyType = policyTypes && policyTypes.length > 0 ? policyTypes.find(p => p.id === record.policy_type_id) : null;
  const fields = policyType?.extraction_fields || [];
  const policeNoVariants = ['yenileme_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];

  const labelMap = {
    company_name: 'ŞİRKET',
    policy_type_name: 'ANA TÜR',
    document_type: 'POLİÇE',
    zeyil_type: 'ZEYİL',
    police_zeyil_adi: 'POLİÇE/ZEYİL',
    tanzim_tarihi: 'TANZİM',
    düzenleme_tarihi: 'TANZİM',
    duzenleme_tarihi: 'TANZİM',
    baslangic_tarihi: 'BAŞLANGIÇ',
    başlangıç_tarihi: 'BAŞLANGIÇ',
    baslangıç_tarihi: 'BAŞLANGIÇ',
    başlagıç_tarihi: 'BAŞLANGIÇ',
    bitis_tarihi: 'BİTİŞ',
    bitiş_tarihi: 'BİTİŞ',
    adi_soyadi: 'SİGORTALI',
    adı_soyadı: 'SİGORTALI',
    sigortali_adi: 'SİGORTALI',
    sigortalı_adı: 'SİGORTALI',
    police_no: 'POLİÇE NO',
    policeno: 'POLİÇE NO',
    yenileme_no: 'POLİÇE NO',
    zeyil_no: 'ZEYİL NO',
    ürün_no: 'POLİÇE NO',
    urun_no: 'POLİÇE NO',
    yenileme: 'POLİÇE NO',
    zeyil: 'POLİÇE NO',
    ürünno: 'POLİÇE NO',
    urunno: 'POLİÇE NO',
    plaka: 'PLAKA',
    arac_plaka: 'PLAKA',
    araç_plaka: 'PLAKA',
    brüt_prim: 'BRÜT PRİM',
    brut_prim: 'BRÜT PRİM',
    prim: 'PRİM',
    düzenleme_tarihi: 'DÜZENLEME TARİHİ',
    duzenleme_tarihi: 'DÜZENLEME TARİHİ',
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

      const kur = typeof record.extracted_data?.kur === 'number' && record.extracted_data.kur > 1
        ? record.extracted_data.kur
        : 1;
      numericValue = numericValue * kur;

      const zeyilStatus = String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      if (zeyilStatus.includes('iptal')) {
        numericValue = -Math.abs(numericValue);
      }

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

  // Şablon modunda kişisel veriler gösterilmez — sadece yapısal bilgiler kalır
  const TEMPLATE_HIDDEN_KEYS = new Set([
    'adi_soyadi', 'adı_soyadı', 'sigortali_adi', 'sigortalı_adi', 'sigortalı_adı',
    'police_no', 'policeno', 'yenileme_no', 'zeyil_no', 'ürün_no', 'urun_no', 'yenileme', 'zeyil', 'ürünno', 'urunno',
    'plaka', 'arac_plaka', 'araç_plaka',
    'prim', 'brüt_prim', 'brut_prim', 'prim_tutarı',
    'tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi',
    'baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi',
    'bitis_tarihi', 'bitiş_tarihi',
    'para_birimi', 'kur'
  ]);

  const isTemplateHiddenKey = (key) => isTemplateMode && TEMPLATE_HIDDEN_KEYS.has(key);

  const standardFieldsToDisplay = [];
  const otherFieldsToDisplay = []; // kept for compatibility but no longer displayed
  const addedKeys = new Set(['description', 'police_zeyil_adi']);

  STANDARD_EXTRACTION_FIELDS.forEach(f => {
    if (!addedKeys.has(f.key) && !isTemplateHiddenKey(f.key)) {
      standardFieldsToDisplay.push({ key: f.key, label: f.label });
      addedKeys.add(f.key);
    }
  });

  if (policyType?.extraction_fields) {
    policyType.extraction_fields.forEach(f => {
      const actualKey = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
      if (!addedKeys.has(actualKey) && !isTemplateHiddenKey(actualKey)) {
        otherFieldsToDisplay.push({ key: actualKey, label: f.label ? f.label.toUpperCase() : getFieldLabel(actualKey) });
        addedKeys.add(actualKey);
      }
    });
  }

  if (record.extracted_data) {
    const seenLabels = new Set([...standardFieldsToDisplay, ...otherFieldsToDisplay].map(field => field.label));
    Object.keys(record.extracted_data).forEach(k => {
      const actualKey = policeNoVariants.includes(k.toLowerCase()) ? 'police_no' : k;
      const normalizedLabel = getFieldLabel(actualKey);
      if (!addedKeys.has(actualKey) && !seenLabels.has(normalizedLabel) && !isTemplateHiddenKey(actualKey)) {
        otherFieldsToDisplay.push({ key: actualKey, label: normalizedLabel });
        addedKeys.add(actualKey);
        seenLabels.add(normalizedLabel);
      }
    });
  }

  const fieldColors = [
    'bg-slate-50/80 border-slate-200/60 hover:border-slate-300 text-slate-900',
    'bg-slate-50/60 border-slate-200/50 hover:border-slate-300 text-slate-900',
    'bg-gray-50/70 border-gray-200/50 hover:border-gray-300 text-gray-900',
    'bg-zinc-50/60 border-zinc-200/50 hover:border-zinc-300 text-zinc-900',
    'bg-neutral-50/70 border-neutral-200/50 hover:border-neutral-300 text-neutral-900',
    'bg-stone-50/60 border-stone-200/50 hover:border-stone-300 text-stone-900',
    'bg-slate-50/50 border-slate-200/40 hover:border-slate-300 text-slate-900',
    'bg-gray-50/60 border-gray-200/40 hover:border-gray-300 text-gray-900'
  ];

  const getColorForKey = (key) => {
    if (key === 'anatur' && !record.policy_type_id) {
      return 'bg-orange-50/70 border-orange-200/60 hover:border-orange-300 text-orange-950';
    }
    if (key === 'document_type' && !record.document_type) {
      return 'bg-orange-50/70 border-orange-200/60 hover:border-orange-300 text-orange-950';
    }
    if (key === 'zeyil' && record.document_type === 'Zeyil') {
      const zt = (record.zeyil_type || '').trim();
      // Zeyil türü boş, genel "Zeyil" veya plus/minus/zero değilse eksik olarak işaretle
      if (!zt || zt.toLocaleLowerCase('tr-TR') === 'zeyil' || !['plus', 'minus', 'zero'].includes(zt)) {
        return 'bg-orange-50/70 border-orange-200/60 hover:border-orange-300 text-orange-950';
      }
    }
    return fieldColors[0];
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

  const showPdf = Boolean(record?.template_file_url || record?.file_url);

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
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, updatePayload);
      }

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

  const visibleOtherFields = otherFieldsToDisplay;

  const renderEditableFields = () => {
    // Şablon modunda kişisel veriler gizlense bile yapısal alanlar (Açıklama, Şirket, Ana Tür, Belge Türü) her zaman gösterilir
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
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50" onClick={handleToggleTemplate} disabled={isTogglingTemplate}>
                  {isTogglingTemplate ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />}
                  {isTogglingTemplate ? 'Kaydediliyor...' : 'Referans Yap'}
                </Button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <div className={`p-2.5 border rounded-lg group shadow-sm ${getColorForKey('sirket')}`}>
              <p className="text-[11px] font-semibold opacity-60 mb-1">ŞİRKET</p>
              <p className="font-semibold text-sm cursor-pointer hover:underline underline-offset-4" onClick={async () => {
                if (record.company_id) {
                  try {
                    const allTemplates = await base44.entities.PolicyTemplate.filter({ company_id: record.company_id });
                    const policyTypeName = record.policy_type_name || policyTypes.find(p => p.id === record.policy_type_id)?.name;
                    const normTypeName = policyTypeName ? String(policyTypeName).trim().toLocaleLowerCase('tr-TR') : null;

                    const filtered = normTypeName
                      ? (allTemplates || []).filter(t => {
                          const tTypeName = t.policy_type_name ? String(t.policy_type_name).trim().toLocaleLowerCase('tr-TR') : null;
                          return tTypeName === normTypeName || t.policy_type_id === record.policy_type_id || t.template_number === record.used_template_number;
                        })
                      : (allTemplates || []);

                    const uniqueTemplates = Array.from(new Map(filtered.map(t => [t.template_number || t.id, t])).values());
                    setCompanyTemplates(uniqueTemplates.sort((a, b) => {
                      if (record.used_template_number) {
                        if (a.template_number === record.used_template_number) return -1;
                        if (b.template_number === record.used_template_number) return 1;
                      }
                      return (a.extracted_data?.description || '').localeCompare(b.extracted_data?.description || '', 'tr');
                    }));
                    setShowCompanyTemplates(!showCompanyTemplates);
                  } catch (e) {
                    toast.error('Şablonlar yüklenemedi: ' + e.message);
                  }
                }
              }} title="Referans şablonları görmek için tıklayın">
                {record.company_name || 'Veri Yok'}
              </p>
              {showCompanyTemplates && companyTemplates.length > 0 && (
                <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
                  {companyTemplates.map(tmpl => (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => setOpenTemplateRecord(tmpl)}
                      className="w-full text-left p-2 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-amber-900 break-words">{tmpl.extracted_data?.description || tmpl.policy_type_name || 'Şablon'}</span>
                        <div className="flex items-center gap-1">
                          {tmpl.template_number && (
                            <Badge variant="secondary" className="bg-amber-100 text-amber-700 border-amber-200 text-[10px] shrink-0">
                              {tmpl.template_number}
                            </Badge>
                          )}
                          {!isTemplateMode && (
                            <Button 
                              size="sm" 
                              variant="outline" 
                              className="h-6 text-[10px] px-2 bg-amber-200 text-amber-800 border-amber-300 hover:bg-amber-300"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (window.confirm(`Bu poliçeyi ${tmpl.template_number} şablonuna bağlamak istediğinize emin misiniz?`)) {
                                  try {
                                    await entityAPI.update(record.id, {
                                      used_template_number: tmpl.template_number,
                                      extraction_status: 'completed',
                                      extraction_error: null
                                    });
                                    setRecord(prev => ({
                                      ...prev,
                                      used_template_number: tmpl.template_number,
                                      extraction_status: 'completed',
                                      extraction_error: null
                                    }));
                                    toast.success(`Poliçe başarıyla ${tmpl.template_number} şablonuna bağlandı.`);
                                    if (onRefresh) onRefresh();
                                  } catch (error) {
                                    toast.error('Hata: ' + error.message);
                                  }
                                }
                              }}
                            >
                              Kullan
                            </Button>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {showCompanyTemplates && companyTemplates.length === 0 && (
                <p className="mt-2 text-xs text-muted-foreground italic">Bu şirkete ait referans şablon bulunamadı.</p>
              )}
            </div>

            {renderField({ key: 'description', label: getFieldLabel('description') })}

            <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${getColorForKey('anatur')}`}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-semibold opacity-60">ANA TÜR</p>
                <Button variant="ghost" size="sm" onClick={() => setShowNewTypeForm(true)} className="h-5 text-[10px] text-primary -my-1 -mr-1 px-2">
                  + Yeni Tanımla
                </Button>
              </div>
              <Select
                value={record.policy_type_id || 'none'}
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
                      const newType = await base44.entities.PolicyType.create({ name: newName, extraction_fields: STANDARD_EXTRACTION_FIELDS });
                      typeId = newType.id;
                      typeName = newType.name;
                    } else {
                      const selectedType = policyTypes.find(p => p.id === val);
                      typeName = selectedType?.name || null;
                    }

                    if (canPersistTemplateChanges) {
                      await entityAPI.update(record.id, { policy_type_id: typeId, policy_type_name: typeName });
                    }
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
                <SelectTrigger className="h-7 text-xs w-full bg-transparent border-transparent hover:bg-slate-100/50">
                  <SelectValue placeholder="Tür Seçin">
                    {record.policy_type_id
                      ? (policyTypes.find(p => p.id === record.policy_type_id)?.name || record.policy_type_name || 'Tür Seçin')
                      : 'Tür Seçin'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Yok</SelectItem>
                  {uniqueTypeNames.filter(name => String(name).trim().toLocaleLowerCase('tr-TR') !== 'yok' && String(name).trim().toLocaleLowerCase('tr-TR') !== 'none').map(name => {
                    const existingPt = policyTypes.find(pt => pt.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
                    const value = existingPt ? existingPt.id : `new:${name}`;
                    return <SelectItem key={value} value={value}>{name}</SelectItem>;
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${record.extracted_data?._auto_assigned_document_type ? 'bg-yellow-50 border-yellow-400 hover:border-yellow-500 text-yellow-950 ring-2 ring-yellow-300' : getColorForKey('document_type')}`}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-semibold opacity-60">BELGE TÜRÜ</p>
                {record.extracted_data?._auto_assigned_document_type && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-semibold text-yellow-700 bg-yellow-200 px-2 py-0.5 rounded border border-yellow-300">⚠️ Otomatik Atandı</span>
                    <Button 
                      size="sm" 
                      variant="ghost" 
                      className="h-5 text-[10px] px-2 text-yellow-800 hover:bg-yellow-200/50 -my-1 border border-yellow-300/50"
                      onClick={async (e) => {
                        e.stopPropagation();
                        const docType = record.document_type || getDerivedDocumentType(record) || 'Poliçe';
                        if (docType === 'Zeyil' && !record.zeyil_type) {
                          toast.error('Zeyil türü seçilmeden onaylanamaz. Lütfen Zeyil Türü alanını doldurun.');
                          return;
                        }
                        const newData = { ...record.extracted_data };
                        delete newData._auto_assigned_document_type;
                        try {
                          if (canPersistTemplateChanges) {
                            await entityAPI.update(record.id, { extracted_data: newData, document_type: docType });
                          }
                          setRecord(prev => ({ ...prev, extracted_data: newData, document_type: docType }));
                          toast.success('Belge türü onaylandı.');
                        } catch (err) {
                          toast.error('Hata: ' + err.message);
                        }
                      }}
                    >
                      <Check className="w-3 h-3 mr-1" /> Doğrula
                    </Button>
                  </div>
                )}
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
                    // Kullanıcı manuel değiştirdi, otomatik atama işaretini kaldır
                    delete newData._auto_assigned_document_type;
                    
                    if (newDocumentType === 'Zeyil' && !nextZeyilType) {
                      toast.info('Lütfen Zeyil Türü seçiniz.');
                    } else {
                      if (canPersistTemplateChanges) {
                        await entityAPI.update(record.id, { extracted_data: newData, document_type: newDocumentType, zeyil_type: nextZeyilType });
                      }
                      toast.success('Belge türü güncellendi');
                    }
                    
                    setRecord(prev => ({ ...prev, extracted_data: newData, document_type: newDocumentType, zeyil_type: nextZeyilType }));
                    setFieldValues(prev => ({ ...prev, police_zeyil_adi: newData.police_zeyil_adi }));
                    
                    if (newDocumentType === 'Zeyil' && !nextZeyilType) {
                      return; // Zeyil türü seçilmeden DB kaydı/şablon kontrolü yapılmaz
                    }
                    
                    if (isTemplateMode && record.template_number) {
                       const isCurrentlyZeyilRef = record.template_number.includes('-ZEYIL-');
                       const shouldBeZeyil = newDocumentType === 'Zeyil';
                       if (isCurrentlyZeyilRef !== shouldBeZeyil) {
                          try {
                              const res = await base44.functions.invoke('autoRegenerateTemplateNumber', { template_id: record.id, check_only: true });
                              if (res.data && !res.data.error) {
                                  if (res.data.action === 'merge') {
                                      if (window.confirm(`Bu özelliklere sahip mevcut bir şablon (${res.data.matching_template_number}) bulundu. Poliçeler bu şablona aktarılıp şu anki şablon birleştirilsin mi?`)) {
                                          const mergeRes = await base44.functions.invoke('renameTemplateNumber', {
                                              template_id: record.id,
                                              old_number: record.template_number,
                                              new_number: res.data.matching_template_number,
                                              merge_if_exists: true
                                          });
                                          if (!mergeRes.data?.error) {
                                              toast.success(`Şablonlar birleştirildi. Yeni numara: ${res.data.matching_template_number}`);
                                              setRecord(prev => ({ ...prev, template_number: res.data.matching_template_number }));
                                              if (onRefresh) onRefresh();
                                              onClose();
                                          }
                                      }
                                  } else if (res.data.action === 'suggest_new') {
                                      if (window.confirm(`Bu türde mevcut bir şablon bulunamadı. Yeni bir şablon numarası (${res.data.new_number_suggestion}) oluşturulsun mu?`)) {
                                          const updateRes = await base44.functions.invoke('autoRegenerateTemplateNumber', { template_id: record.id, execute: true });
                                          if (!updateRes.data?.error) {
                                              toast.success(`Şablon numarası ${res.data.new_number_suggestion} olarak güncellendi.`);
                                              setRecord(prev => ({ ...prev, template_number: res.data.new_number_suggestion }));
                                              if (onRefresh) onRefresh();
                                          }
                                      }
                                  }
                              }
                          } catch(err) {
                              console.error('Şablon numarası güncellenemedi', err);
                          }
                       }
                    }

                    if (onRefresh) onRefresh();
                  } catch (e) {
                    const errorMessage = e?.response?.data?.error || e.message;
                    toast.error('Hata: ' + errorMessage);
                  } finally {
                    setSavingZeyil(false);
                  }
                }}
              >
                <SelectTrigger className="h-7 text-xs w-full bg-transparent border-transparent hover:bg-slate-100/50">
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
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] font-semibold opacity-60">ZEYİL TÜRÜ</p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 text-[10px] text-purple-600 px-2"
                    onClick={handleAiMatchZeyil}
                    disabled={addingZeyilDef || matchingZeyilAi}
                  >
                    {matchingZeyilAi ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Wand2 className="w-3 h-3 mr-1" />}
                    YZ ile Eşleştir
                  </Button>
                </div>

                {/* ZEYİL TÜRÜ (Kategori) - Dropdown Seçim */}
                <div className="mb-3 p-2.5 bg-blue-50 rounded-lg border border-blue-200">
                  <Select
                    value={record.zeyil_type || ''}
                    disabled={savingZeyil}
                    onValueChange={async (value) => {
                      setSavingZeyil(true);
                      try {
                        if (canPersistTemplateChanges) {
                          await entityAPI.update(record.id, { zeyil_type: value || null });
                        }
                        setRecord(prev => ({ ...prev, zeyil_type: value || null }));
                        toast.success('Zeyil türü güncellendi');
                        if (onRefresh) onRefresh();
                      } catch (e) {
                        toast.error('Hata: ' + (e?.response?.data?.error || e.message));
                      } finally {
                        setSavingZeyil(false);
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white border-blue-200">
                      <SelectValue placeholder="Seçiniz..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={null}>Tanımlanmamış</SelectItem>
                      {Object.entries(ZEYIL_CATEGORIES).map(([key, val]) => (
                        <SelectItem key={key} value={key}>{val.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Alt Zeyil Türü (PDF'den çıkarılan asıl ad) - Dropdown */}
                {record.extracted_data?.police_zeyil_adi && (
                  <div className="pt-3 border-t border-slate-200">
                    <p className="text-[10px] font-semibold text-slate-500 mb-2">ALT ZEYİL TÜRÜ (PDF'den)</p>
                    <Select
                      value={record.extracted_data?.police_zeyil_adi || ''}
                      disabled={savingZeyil}
                      onValueChange={async (value) => {
                        setSavingZeyil(true);
                        try {
                          const newData = { ...record.extracted_data, police_zeyil_adi: value };
                          if (canPersistTemplateChanges) {
                            await entityAPI.update(record.id, { extracted_data: newData });
                          }
                          setRecord(prev => ({ ...prev, extracted_data: newData }));
                          setFieldValues(prev => ({ ...prev, police_zeyil_adi: value }));
                          toast.success('Alt zeyil türü güncellendi');
                          if (onRefresh) onRefresh();
                        } catch (e) {
                          toast.error('Hata: ' + (e?.response?.data?.error || e.message));
                        } finally {
                          setSavingZeyil(false);
                        }
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs bg-white border-slate-200">
                        <SelectValue placeholder="Alt türü seçiniz..." />
                      </SelectTrigger>
                      <SelectContent>
                        {(() => {
                          const allOptions = new Set();
                          if (record.extracted_data?.police_zeyil_adi) {
                            allOptions.add(record.extracted_data.police_zeyil_adi);
                          }
                          if (zeyilTypes && typeof zeyilTypes === 'object') {
                            Object.values(zeyilTypes).forEach((data) => {
                              if (data && typeof data === 'object') {
                                const canonicals = data.canonical_names || {};
                                if (canonicals && typeof canonicals === 'object') {
                                  Object.keys(canonicals).forEach(c => allOptions.add(c));
                                  Object.values(canonicals).forEach((aliases) => {
                                    if (Array.isArray(aliases)) {
                                      aliases.forEach(a => allOptions.add(a));
                                    }
                                  });
                                }
                              }
                            });
                          }
                          return Array.from(allOptions).sort().map(option => (
                            <SelectItem key={option} value={option}>{option}</SelectItem>
                          ));
                        })()}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}



            {/* Duplicate-filtered standard fields */}
            {(() => {
              const shownLabels = new Set();
              return standardFieldsToDisplay.filter(f => {
                const group = DUPLICATE_GROUPS.find(g => g.includes(f.key));
                if (group) {
                  if (group.some(k => shownLabels.has(k))) return false;
                }
                shownLabels.add(f.key);
                if (HIGHLIGHT_KEYS.has(f.key)) return false;
                return true;
              }).map(renderField);
            })()}

          </div>


        </div>


      </div>
    );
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
      {isTemplateMode && (
        <Dialog open={showRenameDialog} onOpenChange={setShowRenameDialog}>
          <DialogContent className="sm:max-w-md" style={{ zIndex: 200 }}>
            <DialogHeader>
              <DialogTitle>Şablon Numarasını Değiştir</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Yeni Şablon Numarası Yazın</Label>
                <Input 
                  value={newTemplateNumber} 
                  onChange={e => setNewTemplateNumber(e.target.value)} 
                  placeholder="Örn: AXA-001"
                />
              </div>
              
              {availableTemplates.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-muted-foreground flex items-center gap-2">
                    <span className="flex-1 h-px bg-border"></span>
                    <span className="text-[10px] uppercase">Veya Mevcut Şablonlardan Seçin</span>
                    <span className="flex-1 h-px bg-border"></span>
                  </Label>
                  <Select value={availableTemplates.some(t => t.template_number === newTemplateNumber) ? newTemplateNumber : ''} onValueChange={setNewTemplateNumber}>
                    <SelectTrigger>
                      <SelectValue placeholder="Mevcut şablonlardan seç..." />
                    </SelectTrigger>
                    <SelectContent style={{ zIndex: 210 }}>
                      {availableTemplates.map(t => (
                        <SelectItem key={t.id} value={t.template_number}>
                          {t.template_number} - {t.extracted_data?.description || t.policy_type_name || 'İsimsiz Şablon'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {availableTemplates.some(t => t.template_number === newTemplateNumber) && (
                    <p className="text-[11px] text-muted-foreground bg-amber-50 p-2 rounded border border-amber-100 mt-2">
                      ⚠️ Mevcut bir şablon seçtiniz. Bu işlem mevcut şablonu koruyacak ve elinizdeki bu şablon <strong>silinip</strong> poliçeleri ona aktarılacaktır (Birleştirme İşlemi).
                    </p>
                  )}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowRenameDialog(false)} disabled={isRenaming}>İptal</Button>
              <Button onClick={executeRename} disabled={isRenaming}>
                {isRenaming ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Kaydet
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <Dialog open onOpenChange={onClose}>
        <DialogContent className={showPdf ? 'max-w-[98vw] w-[98vw] max-h-[98vh] h-[98vh] flex flex-col overflow-hidden p-3 md:p-4' : 'max-w-[98vw] md:max-w-5xl max-h-[95vh] overflow-y-auto'}>
          <DialogHeader className="pr-8">
            <DialogTitle className="flex items-center gap-2 flex-wrap text-base md:text-lg">
              <FileText className="w-5 h-5 text-primary shrink-0" />
              <span>{isTemplateMode ? 'Şablon Detayı' : 'Poliçe Detayı'}</span>
              {isTemplateMode && (
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="bg-amber-100 text-amber-700 gap-1 border-amber-200">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Referans Şablon {record.template_number ? `(${record.template_number})` : ''}
                  </Badge>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 text-amber-700 hover:text-amber-800 hover:bg-amber-100/50 -ml-1"
                    onClick={openRenameDialog}
                    title="Şablon Numarasını Değiştir"
                  >
                    <Pencil className="w-3 h-3" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 text-amber-700 hover:text-amber-800 hover:bg-amber-100/50 -ml-1"
                    onClick={async () => {
                      const loadingToast = toast.loading('Şablon numarası kontrol ediliyor...');
                      try {
                          const res = await base44.functions.invoke('autoRegenerateTemplateNumber', { template_id: record.id, check_only: true });
                          if (res.data?.error) throw new Error(res.data.error);
                          
                          if (res.data.action === 'merge') {
                              toast.dismiss(loadingToast);
                              if (window.confirm(`Bu özelliklere sahip mevcut bir şablon (${res.data.matching_template_number}) bulundu. Poliçeler bu şablona aktarılıp şu anki şablon birleştirilsin mi?`)) {
                                  const mergeRes = await base44.functions.invoke('renameTemplateNumber', {
                                      template_id: record.id,
                                      old_number: record.template_number,
                                      new_number: res.data.matching_template_number,
                                      merge_if_exists: true
                                  });
                                  if (!mergeRes.data?.error) {
                                      toast.success(`Şablonlar birleştirildi. Yeni numara: ${res.data.matching_template_number}`);
                                      setRecord(prev => ({ ...prev, template_number: res.data.matching_template_number }));
                                      if (onRefresh) onRefresh();
                                      onClose();
                                  }
                              }
                          } else if (res.data.action === 'suggest_new') {
                              toast.dismiss(loadingToast);
                              if (res.data.new_number_suggestion === record.template_number) {
                                  toast.info('Şablon numarası zaten güncel.');
                                  return;
                              }
                              if (window.confirm(`Mevcutta bu türde bir şablon bulunamadı. Yeni bir şablon numarası (${res.data.new_number_suggestion}) oluşturulsun mu?`)) {
                                  const updateRes = await base44.functions.invoke('autoRegenerateTemplateNumber', { template_id: record.id, execute: true });
                                  if (!updateRes.data?.error) {
                                      toast.success(`Şablon no ${res.data.new_number_suggestion} olarak güncellendi.`);
                                      setRecord(prev => ({ ...prev, template_number: res.data.new_number_suggestion }));
                                      if (onRefresh) onRefresh();
                                  }
                              }
                          }
                      } catch (e) {
                          toast.error(`Hata: ${e?.response?.data?.error || e.message}`, { id: loadingToast });
                      }
                    }}
                    title="Şablon Numarasını Otomatik Yeniden Belirle"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </Button>
                </div>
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
    </>
  );
}