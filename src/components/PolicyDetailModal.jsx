import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { FileText, ExternalLink, Pencil, Check, X, AlertCircle, Loader2, RefreshCw, Wand2, Sparkles, Star, BrainCircuit, Shield, AlertTriangle, ChevronDown, ChevronRight, Download, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';
import { safeHttpUrl } from '@/lib/safeUrl';
import AiInsightsPanel from '@/components/AiInsightsPanel';
import { parseTurkishNumber } from '@/lib/utils';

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
  { key: 'dask_police_no', label: 'DASK POLİÇE NO', type: 'text', extraction_hint: 'DASK poliçe numarası (sadece DASK poliçeleri)', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Zeyilname numarası', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'Para birimi kodu', is_required: true },
  { key: 'kur', label: 'KUR', type: 'number', extraction_hint: 'Döviz kuru', is_required: true }
];

export default function PolicyDetailModal({ record: initialRecord, policyTypes, companies = [], typeGroups = {}, globalMainTypes = [], hideEditableFields = false, onClose, onRefresh }) {
  const entityAPI = base44.entities.PolicyRecord;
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
  const [newTypeInput, setNewTypeInput] = useState('');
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
  // Aynı anda yalnızca tek işlem çalışır; hangi butonun çalıştığını göstermek için
  const [analyzingKind, setAnalyzingKind] = useState(null);
  const [openTemplateRecord, setOpenTemplateRecord] = useState(null);
  const [pdfSearchText, setPdfSearchText] = useState('');
  const [pdfSearchKey, setPdfSearchKey] = useState(0);
  const [zeyilTypes, setZeyilTypes] = useState(ZEYIL_OPTIONS);
  const [addingZeyilDef, setAddingZeyilDef] = useState(false);
  const [editingNewZeyilDef, setEditingNewZeyilDef] = useState(false);
  const [newZeyilDefName, setNewZeyilDefName] = useState('');
  const [matchingZeyilAi, setMatchingZeyilAi] = useState(false);
  const pdfPaneRef = useRef(null);
  const pdfFrameRef = useRef(null);

  const handleFullscreenPdf = () => {
    const el = pdfFrameRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
    }
  };
  const [currentUser, setCurrentUser] = useState(null);
  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    base44.auth.me().then(setCurrentUser).catch(() => {});
  }, []);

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

  // Kayıttan gelen adres yalnızca http(s) ise kullanılır (javascript:/data: reddedilir)
  const pdfUrl = safeHttpUrl(record?.template_file_url || record?.file_url || '');
  const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  
  // PDF.js hosted viewer — #search= hash parametresiyle vurgulama (highlight) destekler.
  // Tarayıcıların native PDF görüntüleyicileri (Chrome/Firefox/Edge) #search= desteklemez.
  const pdfJsViewerUrl = pdfUrl
    ? `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(pdfUrl)}`
    : '';
  // Masaüstünde tarayıcının kendi native PDF okuyucusunu kullan (çok daha yüksek kalite ve performans)
  // Mobilde ise Apple/iOS kısıtlamalarından dolayı tüm sayfaları görebilmek için PDF.js kullan
  const pdfViewerUrl = pdfUrl
    ? (isMobile 
        ? pdfJsViewerUrl
        : pdfUrl)
    : '';

  const currentRecordId = record?.id;
  const currentRecordFileUrl = record?.template_file_url || record?.file_url;
  const canPersistTemplateChanges = Boolean(record?.id);



  // Liste önbelleği ağır metin alanlarını (_ai_insights, ozel_sartlar vb.) taşımadığı için,
  // detay modalı açıldığında kaydın tam halini sunucudan çekip birleştirir (kaydetmede veri kaybını önler)
  useEffect(() => {
    setRecord(initialRecord);
    setZeyilValue(initialRecord.zeyil_type || '');
    setAiPrompt(initialRecord.ai_prompt || '');
    if (!editingField) {
      setFieldValues(initialRecord.extracted_data || {});
    }
    let cancelled = false;
    if (initialRecord?.id) {
      entityAPI.filter({ id: initialRecord.id }, null, 1).then(rows => {
        const full = rows?.[0];
        if (cancelled || !full) return;
        setRecord(prev => ({
          ...prev,
          ...full,
          extracted_data: { ...(full.extracted_data || {}), ...(prev?.extracted_data || {}) },
        }));
      }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [initialRecord?.id]);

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

  const handleAutoAnalyze = async () => {
    setIsAnalyzing(true);
    try {
      await entityAPI.update(record.id, { extraction_status: 'processing' });
      if (onRefresh) await onRefresh();

      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }

      const enhancedPrompt = aiPrompt.trim() || `Zeyil primini belirlerken dikkat et: Net Prim = 0.00 ise "Pirimsiz", negatif ise "Eksi Primli", pozitif ise "Artı Primli" olarak kategorize et.`;

      const res = await base44.functions.invoke('extractPdfData', {
        record_id: currentRecordId,
        file_url: currentRecordFileUrl,
        force_extract: true,
        use_llm: true,
        ai_prompt: enhancedPrompt,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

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
              toast.warning('Analiz tamamlandı ancak PDF\'den veri çıkarılamadı. Yapay zeka notuna ipucu ekleyin.');
            }
          }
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
      if (record?.id) await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: errorMessage });
      setRecord(prev => ({ ...prev, extraction_status: 'failed', extraction_error: errorMessage }));
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReextractAll = async () => {
    setIsAnalyzing(true);
    try {
      const manualFields = Array.isArray(record.extracted_data?._manual_fields) ? record.extracted_data._manual_fields : [];
      const preservedData = record.extracted_data?.description ? { description: record.extracted_data.description } : {};
      // Elle girilen alanları yeniden çıkarmadan koru
      manualFields.forEach(k => {
        if (record.extracted_data?.[k] !== undefined) preservedData[k] = record.extracted_data[k];
      });
      if (manualFields.length > 0) preservedData._manual_fields = manualFields;
      const resetPayload = {
        extraction_status: 'processing',
        extracted_data: preservedData,
        policy_type_id: null,
        policy_type_name: null,
        document_type: null,
        zeyil_type: null
      };
      await entityAPI.update(record.id, resetPayload);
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
        force_reextract_all: true,
        use_llm: true,
        ai_prompt: enhancedPrompt,
        police_zeyil_adi: zeyilValue.trim() || undefined
      });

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
            toast.warning('Analiz tamamlandı ancak PDF\'den veri çıkarılamadı. Yapay zeka notuna ipucu ekleyin.');
          }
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
      if (record?.id) await entityAPI.update(record.id, { extraction_status: 'failed', extraction_error: errorMessage });
      setRecord(prev => ({ ...prev, extraction_status: 'failed', extraction_error: errorMessage }));
      if (onRefresh) onRefresh();
    } finally {
      setIsAnalyzing(false);
    }
  };

  // KREDİSİZ ÇIKARIM: LLM çağırmadan, PDF metni + dosya adı üzerinden regex ile çıkarır
  const handleRegexExtract = async () => {
    setIsAnalyzing(true);
    try {
      if (!currentRecordId || !currentRecordFileUrl) {
        toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
        return;
      }
      const res = await base44.functions.invoke('extractPdfData', {
        record_id: currentRecordId,
        file_url: currentRecordFileUrl,
        force_extract: true
      });
      if (!res.data?.success) throw new Error(res.data?.error || 'Bilinmeyen bir hata oluştu');

      const updated = (await entityAPI.filter({ id: currentRecordId }, null, 1))?.[0];
      if (updated) {
        setRecord(updated);
        setFieldValues(updated.extracted_data || {});
      }
      if (res.data?.missing_fields?.length) {
        toast.warning('Kredisiz çıkarım bitti, eksik alan(lar) var: ' + res.data.missing_fields.join(', '));
      } else {
        toast.success('Kredisiz (regex) çıkarım tamamlandı');
      }
      if (onRefresh) await onRefresh();
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ÖĞRENEN KALIPLAR: doğru çıkmış belgeden YZ ile kalıp üretir, doğrulananları
  // kalıp tanımlarına kaydeder. Sonraki belgeler kredisiz regex ile çıkarılır.
  const handleLearnPatterns = async () => {
    if (!currentRecordId || !currentRecordFileUrl) {
      toast.error('Bu kayıt için işlem yapılamıyor. Listeyi yenileyip tekrar deneyin.');
      return;
    }
    setIsAnalyzing(true);
    try {
      const res = await base44.functions.invoke('learnExtractionPatterns', {
        record_id: currentRecordId,
        use_llm: true
      });
      const data = res.data || {};
      if (!data.success) throw new Error(data.error || data.message || 'Kalıp öğrenilemedi');

      const learned = data.learned || [];
      const skipped = data.skipped || [];
      if (learned.length > 0) {
        toast.success(`${learned.length} kalıp öğrenildi: ${learned.map(l => l.field_key).join(', ')}`);
        if (skipped.length > 0) {
          toast.info(`Öğrenilemeyen alan(lar): ${skipped.map(s => s.field_key).join(', ')}`);
        }
      } else {
        toast.info(skipped.length > 0
          ? 'Yeni kalıp öğrenilemedi. Atlanan alanlar: ' + skipped.map(s => s.field_key).join(', ')
          : 'Yeni kalıp öğrenilemedi.');
      }
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveFieldValue = async (key) => {
    const manualFields = Array.isArray(record.extracted_data?._manual_fields) ? record.extracted_data._manual_fields : [];
    const newManualFields = manualFields.includes(key) ? manualFields : [...manualFields, key];
    const newData = { ...record.extracted_data, [key]: fieldValues[key], _manual_fields: newManualFields };
    if (key === 'kur') {
      newData.kur_source = 'manual';
      delete newData.kur_date;
      delete newData.kur_requested_date;
    }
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
        setRecord(prev => ({ ...prev, document_type: 'Zeyil', zeyil_type: definedKey }));
        toast.success(`"${rawZeyil}" → "${definedKey}" olarak eşleştirildi.`);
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
      delete newData._is_bilgilendirme;
      
      const newPrompt = aiPrompt.trim() || null;

      await entityAPI.update(record.id, {
        extracted_data: newData,
        ai_prompt: newPrompt,
        document_type: docType,
        zeyil_type: record.zeyil_type || null,
        extraction_status: 'completed',
        extraction_error: null
      });

      setRecord(prev => ({ ...prev, extracted_data: newData, ai_prompt: newPrompt, document_type: docType, extraction_status: 'completed', extraction_error: null }));
      setEditingField(null);

      toast.success('Tüm değişiklikler kaydedildi');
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
    dask_police_no: 'DASK POLİÇE NO',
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
    if (f?.type === 'currency' || DUPLICATE_GROUPS[2].includes(actualKey)) {
      let numericValue = parseTurkishNumber(value);
      if (!Number.isFinite(numericValue)) numericValue = 0;

      const parsedKur = parseTurkishNumber(record.extracted_data?.kur);
      const currency = String(record.extracted_data?.para_birimi || '').trim().toUpperCase();
      if (['USD', 'EUR', 'GBP'].includes(currency) &&
          ((!(parsedKur > 1) && !(record.extracted_data?._manual_fields || []).includes('kur')) || record.extracted_data?.kur_source === 'live')) {
        return <span className="text-muted-foreground">Düzenleme tarihi kuru gerekli</span>;
      }
      const kur = Number.isFinite(parsedKur) && parsedKur > 0 ? parsedKur : 1;
      numericValue = numericValue * kur;

      const zeyilStatus = String(record.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR');
      if (zeyilStatus.includes('iptal')) {
        numericValue = -Math.abs(numericValue);
      }

      const formatted = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(numericValue));
      // Döviz poliçelerinde TL karşılığının yanında belgedeki orijinal döviz tutarını da göster
      const showOriginal = ['USD', 'EUR', 'GBP'].includes(currency);
      const originalAmount = parseTurkishNumber(value);
      const originalText = showOriginal && Number.isFinite(originalAmount)
        ? ` (${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(originalAmount))} ${currency})`
        : '';
      if (numericValue < 0) return <span className="text-red-600 font-bold">{formatted}{originalText}</span>;
      return <span>{formatted}{originalText}</span>;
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



  const standardFieldsToDisplay = [];
  const otherFieldsToDisplay = []; // kept for compatibility but no longer displayed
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
    const seenLabels = new Set([...standardFieldsToDisplay, ...otherFieldsToDisplay].map(field => field.label));
    Object.keys(record.extracted_data).forEach(k => {
      const actualKey = policeNoVariants.includes(k.toLowerCase()) ? 'police_no' : k;
      const normalizedLabel = getFieldLabel(actualKey);
      if (!addedKeys.has(actualKey) && !seenLabels.has(normalizedLabel)) {
        otherFieldsToDisplay.push({ key: actualKey, label: normalizedLabel });
        addedKeys.add(actualKey);
        seenLabels.add(normalizedLabel);
      }
    });
  }

  const fieldColors = [
    'bg-muted/40 border-slate-200/60 hover:border-slate-300 text-slate-900',
    'bg-muted/40 border-slate-200/50 hover:border-slate-300 text-slate-900',
    'bg-muted/40 border-gray-200/50 hover:border-gray-300 text-gray-900',
    'bg-zinc-50/60 border-zinc-200/50 hover:border-zinc-300 text-zinc-900',
    'bg-neutral-50/70 border-neutral-200/50 hover:border-neutral-300 text-neutral-900',
    'bg-stone-50/60 border-stone-200/50 hover:border-stone-300 text-stone-900',
    'bg-muted/40 border-slate-200/40 hover:border-slate-300 text-slate-900',
    'bg-muted/40 border-gray-200/40 hover:border-gray-300 text-gray-900'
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
    const data = record.extracted_data || {};
    const invalidRate = key === 'kur' && ['USD', 'EUR', 'GBP'].includes(String(data.para_birimi || '').toUpperCase()) &&
      (data.kur_source === 'live' || (!(parseTurkishNumber(data.kur) > 1) && !(data._manual_fields || []).includes('kur')));
    const value = invalidRate ? null : data[key];
    const autoFilledKeys = Array.isArray(record.extracted_data?._auto_filled) ? record.extracted_data._auto_filled : [];
    const isAutoFilled = autoFilledKeys.includes(key);

    // Tarihsel kur ile doğrudan poliçede yazılı kuru ayır.
    const currency = String(record.extracted_data?.para_birimi || '').trim().toUpperCase();
    const isForeign = currency && !['TL', 'TRY', '₺', ''].includes(currency);
    const isKurField = key === 'kur';
    const kurSource = record.extracted_data?.kur_source;
    const isHistoricalKur = isKurField && isForeign && kurSource === 'historical';
    // Düzenleme tarihi ileri/geçersiz olduğu için en son yayımlanan kur kullanıldı
    const isLatestKur = isKurField && isForeign && kurSource === 'latest';
    const isPdfKur = isKurField && isForeign && !['historical', 'live', 'latest'].includes(kurSource) && value != null && value !== '';

    let colorClass;
    if (isHistoricalKur || isLatestKur) {
      colorClass = 'bg-amber-50 border-amber-300 hover:border-amber-400 text-amber-950 ring-1 ring-amber-200';
    } else if (isPdfKur) {
      colorClass = 'bg-blue-50 border-blue-300 hover:border-blue-400 text-blue-950 ring-1 ring-blue-200';
    } else if (isAutoFilled) {
      colorClass = 'bg-sky-50 border-sky-300 hover:border-sky-400 text-sky-950 ring-1 ring-sky-200';
    } else {
      colorClass = applyColor ? getColorForKey(key) : 'bg-muted/40 border-slate-200';
    }

    return (
      <div key={key} className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${colorClass}`}>
        <div className="flex justify-between items-start mb-1">
          <p className="text-[11px] font-semibold opacity-60 mt-0.5">{label}{DUPLICATE_GROUPS[2].includes(key) ? ` (${editingField === key ? currency || 'TRY' : 'TL'})` : ''}</p>
          {isHistoricalKur && (
            <span title={`Kur tarihi: ${record.extracted_data?.kur_date || 'Bulunamadı'} (tatilde önceki iş günü)`} className="text-[9px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300">Düzenleme Tarihi Kuru</span>
          )}
          {isLatestKur && (
            <span title={`Poliçenin düzenleme tarihi (${record.extracted_data?.kur_requested_date || 'okunamadı'}) geçerli bir kur tarihi olmadığı için en son yayımlanan kur (${record.extracted_data?.kur_date || 'bilinmiyor'}) kullanıldı. Kuru elle düzeltebilirsiniz.`} className="text-[9px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded border border-amber-300">Güncel Kur (tahmini)</span>
          )}
          {isPdfKur && (
            <span className="text-[9px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded border border-blue-300">Poliçeden</span>
          )}
          {isAutoFilled && !isKurField && (
            <span className="text-[9px] font-semibold text-sky-700 bg-sky-100 px-1.5 py-0.5 rounded border border-sky-300">Sistem Verisi</span>
          )}
        </div>
        {editingField === key ? (
          <div className="flex gap-1">
            <Input
              value={fieldValues[key] || ''}
              onChange={e => setFieldValues(prev => ({ ...prev, [key]: e.target.value }))}
              className="h-7 text-xs bg-card"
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
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity" onClick={(e) => {
              e.stopPropagation();
              setFieldValues(prev => ({ ...prev, [key]: value }));
              setEditingField(key);
            }}>
              <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
            </Button>
          </div>
        )}
      </div>
    );
  };

  const handleDownloadPdf = async () => {
    if (!pdfUrl) return;
    try {
      const res = await fetch(pdfUrl);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      // Gerçek poliçe dosya adını kullan (başındaki rastgele kod olmadan)
      let name = record?.file_name || 'police.pdf';
      if (!name.toLowerCase().endsWith('.pdf')) name += '.pdf';
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      toast.error('İndirme hatası: ' + e.message);
    }
  };

  const showPdf = Boolean(pdfUrl);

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

  // "+ Yeni Tanımla": modal kapatılmadan yeni ana tür oluşturulup kayda atanır
  const handleCreateInlineType = async () => {
    const name = newTypeInput.trim();
    if (!name) {
      toast.error('Lütfen tür adı girin');
      return;
    }
    setIsCreatingType(true);
    try {
      let type = policyTypes.find(pt => String(pt.name || '').trim().toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
      if (!type) {
        type = await base44.entities.PolicyType.create({ name, extraction_fields: STANDARD_EXTRACTION_FIELDS });
      }
      if (canPersistTemplateChanges) {
        await entityAPI.update(record.id, { policy_type_id: type.id, policy_type_name: type.name });
      }
      setRecord(prev => ({ ...prev, policy_type_id: type.id, policy_type_name: type.name }));
      toast.success(`"${type.name}" türü tanımlandı ve atandı.`);
      setNewTypeInput('');
      setShowNewTypeForm(false);
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setIsCreatingType(false);
    }
  };

  const visibleOtherFields = otherFieldsToDisplay;

  const renderEditableFields = () => {
    return (
      <div className="pt-2 space-y-6">
        <div>
          <div className="flex flex-col gap-2 mb-3">
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Temel Veriler</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50" onClick={() => { setAnalyzingKind('regex'); handleRegexExtract(); }} disabled={isAnalyzing}>
                {isAnalyzing && analyzingKind === 'regex' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Kredisiz Çıkar (Regex)
              </Button>
              {isAdmin && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-indigo-600 border-indigo-200 hover:bg-indigo-50" onClick={() => { setAnalyzingKind('learn'); handleLearnPatterns(); }} disabled={isAnalyzing}>
                  {isAnalyzing && analyzingKind === 'learn' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  YZ ile Kalıp Öğren
                </Button>
              )}
              {isAdmin && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-purple-600 border-purple-200 hover:bg-purple-50" onClick={() => { setAnalyzingKind('reextract'); handleReextractAll(); }} disabled={isAnalyzing}>
                  {isAnalyzing && analyzingKind === 'reextract' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  {isAnalyzing && analyzingKind === 'reextract' ? 'Analiz Ediliyor...' : 'YZ ile Baştan Çıkar'}
                </Button>
              )}
              {isAdmin && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-primary border-primary/20 hover:bg-primary/10" onClick={() => { setAnalyzingKind('analyze'); handleAutoAnalyze(); }} disabled={isAnalyzing}>
                  {isAnalyzing && analyzingKind === 'analyze' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  {isAnalyzing && analyzingKind === 'analyze' ? 'Analiz Ediliyor...' : 'YZ ile Eksikleri Bul'}
                </Button>
              )}
              <Button size="sm" className="h-7 text-xs gap-1.5 bg-green-600 hover:bg-green-700 text-white" onClick={handleSaveAll} disabled={isAnalyzing}>
                <Check className="w-3.5 h-3.5" />
                Tümünü Kaydet
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <div className={`p-2.5 border rounded-lg group shadow-sm ${getColorForKey('sirket')}`}>
              <p className="text-[11px] font-semibold opacity-60 mb-1">ŞİRKET</p>
              <p className="font-semibold text-sm">
                {record.company_name || 'Veri Yok'}
              </p>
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

              {showNewTypeForm && (
                <div className="mt-2 flex items-center gap-1.5">
                  <Input
                    autoFocus
                    value={newTypeInput}
                    disabled={isCreatingType}
                    onChange={(e) => setNewTypeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateInlineType();
                      if (e.key === 'Escape') { setShowNewTypeForm(false); setNewTypeInput(''); }
                    }}
                    placeholder="Yeni ana tür adı (örn: Kasko)"
                    className="h-7 text-xs flex-1 bg-card"
                  />
                  <Button size="sm" className="h-7 text-xs px-2" onClick={handleCreateInlineType} disabled={isCreatingType || !newTypeInput.trim()}>
                    {isCreatingType ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Ekle'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs px-2"
                    disabled={isCreatingType}
                    onClick={() => { setShowNewTypeForm(false); setNewTypeInput(''); }}
                  >
                    İptal
                  </Button>
                </div>
              )}
            </div>

            <div className={`p-2.5 border rounded-lg group transition-colors shadow-sm ${record.extracted_data?._auto_assigned_document_type ? 'bg-muted/40 border-yellow-400 hover:border-yellow-500 text-yellow-950 ring-2 ring-yellow-300' : getColorForKey('document_type')}`}>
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
                      document_type: newDocumentType,
                      zeyil_type: nextZeyilType,
                      police_zeyil_adi: newDocumentType === 'Zeyil'
                        ? (currentExtractedValue && currentExtractedValue.toLocaleLowerCase('tr-TR') !== 'poliçe' ? currentExtractedValue : 'Zeyil')
                        : (newDocumentType === 'Poliçe' ? 'Poliçe' : '')
                    };
                    // Kullanıcı manuel değiştirdi, otomatik atama işaretini kaldır
                    delete newData._auto_assigned_document_type;
                    delete newData._is_bilgilendirme;
                    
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
                <div className="mb-3 p-2.5 bg-muted/40 rounded-lg border border-blue-200">
                  <Select
                    value={record.zeyil_type || ''}
                    disabled={savingZeyil}
                    onValueChange={async (value) => {
                      setSavingZeyil(true);
                      try {
                        const curPza = String(record.extracted_data?.police_zeyil_adi || '').trim();
                        const syncedData = {
                          ...record.extracted_data,
                          document_type: 'Zeyil',
                          zeyil_type: value || null,
                          police_zeyil_adi: (!curPza || curPza.toLocaleLowerCase('tr-TR') === 'poliçe') ? 'Zeyil' : curPza
                        };
                        if (canPersistTemplateChanges) {
                          await entityAPI.update(record.id, { extracted_data: syncedData, document_type: 'Zeyil', zeyil_type: value || null });
                        }
                        setRecord(prev => ({ ...prev, extracted_data: syncedData, document_type: 'Zeyil', zeyil_type: value || null }));
                        setFieldValues(prev => ({ ...prev, police_zeyil_adi: syncedData.police_zeyil_adi }));
                        toast.success('Zeyil türü güncellendi');
                        if (onRefresh) onRefresh();
                      } catch (e) {
                        toast.error('Hata: ' + (e?.response?.data?.error || e.message));
                      } finally {
                        setSavingZeyil(false);
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-card border-blue-200">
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
                      <SelectTrigger className="h-8 text-xs bg-card border-slate-200">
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
      {/* ŞABLON SİSTEMİ KALDIRILDI - Rename dialog kaldırıldı */}
      <Dialog open onOpenChange={onClose}>
        <DialogContent className={showPdf ? 'max-w-[98vw] w-[98vw] max-h-[98vh] h-[98vh] flex flex-col overflow-hidden p-3 md:p-4' : 'max-w-[98vw] md:max-w-5xl max-h-[95vh] overflow-y-auto'}>
          <DialogHeader className="pr-8">
            <DialogTitle className="flex items-center gap-2 flex-wrap text-base md:text-lg">
              <FileText className="w-5 h-5 text-primary shrink-0" />
              <span>Poliçe Detayı</span>
            </DialogTitle>
          </DialogHeader>

          {(record.extraction_status === 'failed' || record.extraction_status === 'incomplete_data') && (
            <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs shrink-0 ${record.extraction_status === 'failed' ? 'bg-muted/40 border-red-200 text-red-800' : 'bg-orange-50 border-orange-200 text-orange-800'}`}>
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{record.extraction_status === 'failed' ? 'Bu kayıt neden hatalıya düştü?' : 'Bu kayıt neden eksik?'}</p>
                <p className="mt-0.5 opacity-90">{record.extraction_error || 'Sebep belirtilmemiş.'}</p>
              </div>
            </div>
          )}

          <div className={showPdf ? 'flex flex-col md:flex-row gap-3 md:gap-4 overflow-y-auto md:overflow-hidden flex-1 min-h-0 w-full' : 'space-y-5'}>
            {showPdf && (
              <div ref={pdfPaneRef} className="w-full md:flex-1 min-w-0 h-[42vh] shrink-0 md:h-full md:shrink relative flex flex-col overflow-hidden">
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="hidden md:inline">Sağdaki maddelere tıklayarak PDF'te arama yapabilirsiniz.</span>
                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
                      <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap">
                        <ExternalLink className="w-3.5 h-3.5" /> Yeni sekme
                      </a>
                      <button
                        type="button"
                        onClick={handleDownloadPdf}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" /> İndir
                      </button>
                      <button
                        type="button"
                        onClick={handleFullscreenPdf}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
                      >
                        <Maximize2 className="w-3.5 h-3.5" /> Tam ekran
                      </button>
                      <Button type="button" variant="outline" size="sm" className="h-7 text-xs px-2" onClick={onClose}>
                        Kapat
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
                <div ref={pdfFrameRef} className="flex-1 min-h-0 mt-2 overflow-hidden bg-card">
                  <iframe
                    key={`pdf-${currentRecordId}-${pdfSearchKey}`}
                    src={pdfSearchText.trim() && pdfSearchKey > 0
                      ? `${pdfJsViewerUrl}#search=${encodeURIComponent(pdfSearchText.trim())}&phrase=true&highlightAll=true`
                      : (isMobile ? `${pdfViewerUrl}#zoom=page-width` : `${pdfViewerUrl}#view=FitH`)}
                    className="w-full h-full rounded-lg border border-border bg-card"
                    title="Poliçe PDF"
                  />
                </div>
              </div>
            )}
            {!hideEditableFields ? (
              <div className={showPdf ? 'w-full md:w-[560px] md:shrink-0 overflow-y-auto space-y-5 md:pr-1 flex-1 min-h-0' : 'space-y-5'}>
                {renderEditableFields()}
                <div className="p-4 bg-purple-50/50 border border-purple-100 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 text-purple-800">
                    <BrainCircuit className="w-4 h-4" />
                    <h3 className="font-semibold text-sm">Yapay Zekaya Özel Not</h3>
                  </div>
                  <Textarea value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} placeholder="Yapay zeka için özel talimat..." className="text-xs min-h-[80px] bg-card border-purple-200 resize-y" />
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
              </div>
            )}

          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}