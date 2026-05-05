import { useState, useEffect } from 'react';

import { base44 } from '@/api/base44Client';
import { Plus, Building2, Trash2, Pencil, ChevronDown, ChevronRight, Tag, Settings2, Wand2, Loader2, Sparkles, ArrowRight, AlertCircle, Star, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import MainCategoryManager from '@/components/MainCategoryManager';
import ZeyilTypeManager from '@/components/ZeyilTypeManager';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import CompanyLogo from '@/components/CompanyLogo';
import DetectedTypesPanel from '@/components/companies/DetectedTypesPanel';

const FIELD_TYPES = [
  { value: 'text', label: 'Metin' },
  { value: 'number', label: 'Sayı' },
  { value: 'currency', label: 'Para Birimi' },
  { value: 'date', label: 'Tarih' },
];

function FieldEditor({ fields, onChange }) {
  const addField = () => {
    onChange([...fields, { key: '', label: '', type: 'text', extraction_hint: '', is_required: false }]);
  };

  const updateField = (i, patch) => {
    const updated = [...fields];
    updated[i] = { ...updated[i], ...patch };
    onChange(updated);
  };

  const removeField = (i) => {
    onChange(fields.filter((_, j) => j !== i));
  };

  return (
    <div className="space-y-3">
      {fields.map((f, i) => (
        <div key={i} className="p-3 border border-border rounded-lg space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Alan Anahtarı</Label>
              <Input
                placeholder="police_no"
                value={f.key}
                onChange={e => updateField(i, { key: e.target.value.replace(/\s+/g, '_').toLowerCase() })}
                className="mt-1 h-8 text-sm"
              />
            </div>
            <div>
              <Label className="text-xs">Görünen Ad</Label>
              <Input
                placeholder="Poliçe No"
                value={f.label}
                onChange={e => updateField(i, { label: e.target.value })}
                className="mt-1 h-8 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Tip</Label>
              <Select value={f.type} onValueChange={v => updateField(i, { type: v })}>
                <SelectTrigger className="mt-1 h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end pb-1 gap-2">
              <Switch
                checked={f.is_required}
                onCheckedChange={v => updateField(i, { is_required: v })}
              />
              <Label className="text-xs">Zorunlu</Label>
            </div>
          </div>
          <div>
            <Label className="text-xs">Al İpucu (opsiyonel)</Label>
            <Input
              placeholder="Örn: Sağ üst köşede bulunur"
              value={f.extraction_hint || ''}
              onChange={e => updateField(i, { extraction_hint: e.target.value })}
              className="mt-1 h-8 text-sm"
            />
          </div>
          <Button variant="ghost" size="sm" className="text-red-500 h-7 px-2" onClick={() => removeField(i)}>
            <Trash2 className="w-3 h-3 mr-1" /> Kaldır
          </Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={addField} className="w-full">
        <Plus className="w-4 h-4 mr-2" /> Alan Ekle
      </Button>
    </div>
  );
}



export default function Companies() {
  const [companies, setCompanies] = useState([]);
  const [policyTypes, setPolicyTypes] = useState([]);
  const [expandedCompany, setExpandedCompany] = useState(null);
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [showTypeModal, setShowTypeModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [editingType, setEditingType] = useState(null);
  const [mergeFrom, setMergeFrom] = useState(null);
  const [mergeTo, setMergeTo] = useState(null);
  const [mergeCompanyId, setMergeCompanyId] = useState(null);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [duplicates, setDuplicates] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showDuplicatesModal, setShowDuplicatesModal] = useState(false);
  const [mergeFromCompany, setMergeFromCompany] = useState(null);
  const [mergeToCompany, setMergeToCompany] = useState(null);
  const [suggestingCategory, setSuggestingCategory] = useState(null);
  const [showAiMergeModal, setShowAiMergeModal] = useState(false);
  const [aiMergeCompanyId, setAiMergeCompanyId] = useState(null);
  const [aiMergeLoading, setAiMergeLoading] = useState(false);
  const [aiMergePreview, setAiMergePreview] = useState(null);
  const [aiMergeApplying, setAiMergeApplying] = useState(false);
  const [mainCategories, setMainCategories] = useState({});
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [showZeyilManager, setShowZeyilManager] = useState(false);
  const [zeyilTypes, setZeyilTypes] = useState({
    'Poliçe': [],
    'İptal': [],
    'Plaka Değişikliği': [],
    'Adres Değişikliği': [],
    'Bedel Değişikliği': [],
    'Vade Değişikliği': [],
    'Tecdit': [],
    'Sigortalı Değişikliği': []
  });
  const [showAssignCategoryModal, setShowAssignCategoryModal] = useState(false);
  const [categoryAssignmentType, setCategoryAssignmentType] = useState(null);
  const [policyRecords, setPolicyRecords] = useState([]);
  const [policyTemplates, setPolicyTemplates] = useState([]);
  const [selectedTemplateRecord, setSelectedTemplateRecord] = useState(null);
  const [selectedPolicyRecord, setSelectedPolicyRecord] = useState(null);

  // Lightweight refresh: only reload templates (used by modal for individual field saves)
  const refreshTemplatesOnly = async () => {
    const tmpls = await base44.entities.PolicyTemplate.list();
    setPolicyTemplates(tmpls);
    setSelectedTemplateRecord(prev => {
      if (!prev) return null;
      const updated = tmpls.find(t => t.id === prev.id);
      if (updated) {
        return { ...prev, ...updated, prim_sign: updated.prim_sign, ai_prompt: updated.ai_prompt, document_type: updated.document_type || prev.document_type, zeyil_type: updated.zeyil_type || prev.zeyil_type, extracted_data: updated.extracted_data || prev.extracted_data };
      }
      return prev;
    });
  };

  const loadData = async () => {
    const [c, pt, userSettings] = await Promise.all([
      base44.entities.Company.list(),
      base44.entities.PolicyType.list(),
      loadMainCategoriesAndZeyils(),
    ]);

    let pr = [];
    let prSkip = 0;
    let prBatch = [];
    do {
      prBatch = await base44.entities.PolicyRecord.filter({}, '-created_date', 1000, prSkip);
      pr.push(...prBatch);
      prSkip += 1000;
    } while (prBatch.length === 1000);
    
    // PolicyTemplate'leri şirket bazında yükle
    let tmpls = [];
    let skip = 0;
    let batch = [];
    do {
      batch = await base44.entities.PolicyTemplate.filter({}, '-created_date', 1000, skip);
      tmpls.push(...batch);
      skip += 1000;
    } while (batch.length === 1000);

    // company_id boş şablonları düzelt
    for (const tmpl of tmpls) {
      if (!tmpl.company_id && tmpl.template_number) {
        const usingRecord = pr.find(r => r.used_template_number === tmpl.template_number);
        if (usingRecord) {
          await base44.entities.PolicyTemplate.update(tmpl.id, {
            company_id: usingRecord.company_id,
            company_name: usingRecord.company_name
          });
          tmpl.company_id = usingRecord.company_id;
          tmpl.company_name = usingRecord.company_name;
        }
      }
    }

    let finalTemplates = tmpls;
    const oldTemplates = pr.filter(r => r.is_approved_template);
    if (oldTemplates.length > 0) {
      const normalizeText = (value = '') => String(value).trim().toLowerCase()
        .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
        .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
        .replace(/[^a-z0-9]/g, '');

      for (const old of oldTemplates) {
        if (!tmpls.find(t => t.template_number === old.template_number)) {
          const oldDescNorm = normalizeText(old.extracted_data?.description);
          const existingForDesc = tmpls.find(t => 
            t.company_id === old.company_id && 
            normalizeText(t.extracted_data?.description) === oldDescNorm
          );

          if (!existingForDesc) {
            const newTmpl = await base44.entities.PolicyTemplate.create({
              company_id: old.company_id,
              company_name: old.company_name,
              policy_type_id: old.policy_type_id,
              policy_type_name: old.policy_type_name,
              template_number: old.template_number,
              file_url: old.template_file_url || old.file_url,
              extracted_data: old.extracted_data,
              ai_prompt: old.ai_prompt,
              document_type: old.document_type || (old.template_number?.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe'),
              zeyil_type: old.zeyil_type || (old.template_number?.includes('-ZEYIL-') ? (old.extracted_data?.police_zeyil_adi && old.extracted_data?.police_zeyil_adi.toLowerCase() !== 'poliçe' ? old.extracted_data.police_zeyil_adi : 'Zeyil') : null)
            });
            tmpls.push(newTmpl);
          }
        }
        await base44.entities.PolicyRecord.update(old.id, { is_approved_template: false });
      }
      finalTemplates = await base44.entities.PolicyTemplate.list();
    }

    setCompanies(c);
    setPolicyTypes(pt);
    setPolicyRecords(pr);
    setPolicyTemplates(finalTemplates);
    setSelectedPolicyRecord(prev => prev ? pr.find(record => record.id === prev.id) || prev : null);
    setSelectedTemplateRecord(prev => {
      if (!prev) return null;
      const updated = finalTemplates.find(template => template.id === prev.id);
      if (updated) {
        // Merge updated template data back into the enriched record shape
        return { ...prev, ...updated, prim_sign: updated.prim_sign, ai_prompt: updated.ai_prompt, document_type: updated.document_type || prev.document_type, zeyil_type: updated.zeyil_type || prev.zeyil_type, extracted_data: updated.extracted_data || prev.extracted_data };
      }
      return prev;
    });
    setMainCategories(userSettings.typeGroups || {});
    setZeyilTypes(userSettings.zeyilTypes || []);
    setLoading(false);
    detectDuplicates(c);
  };

  const loadMainCategoriesAndZeyils = async () => {
    try {
      const user = await base44.auth.me();
      if (!user) return { typeGroups: {}, zeyilTypes: [] };
      const settings = await base44.entities.UserSettings.filter({ 
        user_email: user.email 
      });
      let tg = {};
      let zt = {
        'Poliçe': [],
        'İptal': [],
        'Plaka Değişikliği': [],
        'Adres Değişikliği': [],
        'Bedel Değişikliği': [],
        'Vade Değişikliği': [],
        'Tecdit': [],
        'Sigortalı Değişikliği': []
      };
      
      for (const setting of settings) {
        if ((setting.page === 'policies' || setting.page === 'companies')) {
          if (setting.type_groups) { try { tg = JSON.parse(setting.type_groups); } catch(e){} }
          if (setting.zeyil_type_groups) { try { zt = JSON.parse(setting.zeyil_type_groups); } catch(e){} }
          else if (setting.zeyil_types) {
            try {
              const parsed = JSON.parse(setting.zeyil_types);
              zt = Array.isArray(parsed)
                ? parsed.reduce((acc, type) => ({ ...acc, [type]: [] }), {})
                : parsed;
            } catch(e){}
          }
        }
      }
      return { typeGroups: tg, zeyilTypes: zt };
    } catch (e) {
      console.error('Error loading settings:', e);
    }
    return { 
      typeGroups: {}, 
      zeyilTypes: {
        'Poliçe': [],
        'İptal': [],
        'Plaka Değişikliği': [],
        'Adres Değişikliği': [],
        'Bedel Değişikliği': [],
        'Vade Değişikliği': [],
        'Tecdit': [],
        'Sigortalı Değişikliği': []
      }
    };
  };

  const saveMainCategories = async (newCategories) => {
    try {
      const user = await base44.auth.me();
      if (!user) return;
      const settings = await base44.entities.UserSettings.filter({ 
        user_email: user.email 
      });
      
      const relevantSettings = settings.filter(s => s.page === 'policies' || s.page === 'companies');
      
      if (relevantSettings.length > 0) {
        for (const setting of relevantSettings) {
          await base44.entities.UserSettings.update(setting.id, { 
            type_groups: JSON.stringify(newCategories) 
          });
        }
      } else {
        await base44.entities.UserSettings.create({ 
          user_email: user.email, 
          page: 'companies', 
          type_groups: JSON.stringify(newCategories) 
        });
      }
      setMainCategories(newCategories);
      toast.success('Ana türler başarıyla kaydedildi');
    } catch (e) {
      console.error('Error saving main categories:', e);
      toast.error('Ana türler kaydedilemedi');
    }
  };

  const saveZeyilTypes = async (newTypes) => {
    try {
      const user = await base44.auth.me();
      if (!user) return;
      const settings = await base44.entities.UserSettings.filter({ 
        user_email: user.email 
      });
      
      const relevantSettings = settings.filter(s => s.page === 'policies' || s.page === 'companies');
      
      if (relevantSettings.length > 0) {
        for (const setting of relevantSettings) {
          await base44.entities.UserSettings.update(setting.id, { 
            zeyil_type_groups: JSON.stringify(newTypes) 
          });
        }
      } else {
        await base44.entities.UserSettings.create({ 
          user_email: user.email, 
          page: 'companies', 
          zeyil_type_groups: JSON.stringify(newTypes) 
        });
      }
      setZeyilTypes(newTypes);
      toast.success('Zeyil tanımları başarıyla kaydedildi');
    } catch (e) {
      console.error('Error saving zeyil types:', e);
      toast.error('Türler kaydedilemedi');
    }
  };

  const detectDuplicates = async (companiesList) => {
    try {
      const res = await base44.functions.invoke('detectDuplicateCompanies', {});
      if (res.data?.duplicates?.length > 0) {
        setDuplicates(res.data.duplicates);
      }
    } catch (e) {
      console.error('Error detecting duplicates:', e);
    }
  };

  const getPolicyTypesForCompany = (companyId) => {
    const typeMap = new Map();

    for (const record of policyRecords) {
      if (record.company_id === companyId && record.policy_type_id && !typeMap.has(record.policy_type_id)) {
        const type = policyTypes.find(pt => pt.id === record.policy_type_id);
        if (!type) continue;

        const sourceValue = type.extracted_name_source && record.extracted_data
          ? record.extracted_data[type.extracted_name_source]
          : null;

        typeMap.set(record.policy_type_id, {
          type,
          displayName: sourceValue || type.name,
          firstRecord: record
        });
      }
    }

    const result = Array.from(typeMap.values()).map(item => ({
      ...item.type,
      display_name: item.displayName,
      description: item.firstRecord?.extracted_data?.description || item.type.description || ''
    }));

    return result.sort((a, b) => a.display_name.localeCompare(b.display_name, 'tr'));
  };

  useEffect(() => { 
    loadData(); 
    // Her 5 saniyede şablonları tamamını yenile (birleştirme sonrası gösterilmesi için)
    const timer = setInterval(async () => {
      let tmpls = [];
      let skip = 0;
      let batch = [];
      do {
        batch = await base44.entities.PolicyTemplate.filter({}, '-created_date', 1000, skip);
        tmpls.push(...batch);
        skip += 1000;
      } while (batch.length === 1000);
      setPolicyTemplates(tmpls);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const openCompanyModal = (company = null) => {
    setEditingCompany(company);
    setForm(company ? { name: company.name, code: company.code } : { name: '', code: '' });
    setShowCompanyModal(true);
  };

  const openTypeModal = (company, type = null) => {
    const defaultFields = [
      { key: "police_zeyil_adi", label: "Poliçe/Zeyil Adı", type: "text", extraction_hint: "Normal poliçe mi zeyilname mi? (Poliçe/İptal/Plaka Değişikliği vb.)" },
      { key: "police_no", label: "Poliçe No", type: "text", extraction_hint: "Poliçe, Yenileme veya Zeyil Numarası" },
      { key: "plaka", label: "Plaka", type: "text", extraction_hint: "Araç Plakası (Eğer araçla ilgili değilse boş bırak)" },
      { key: "adi_soyadi", label: "Adı Soyadı", type: "text", extraction_hint: "Sigortalı veya Ettiren Adı Soyadı" },
      { key: "baslangic_tarihi", label: "Başlangıç Tarihi", type: "date", extraction_hint: "Poliçe başlangıç tarihi (YYYY-MM-DD)" },
      { key: "brüt_prim", label: "Brüt Prim", type: "number", extraction_hint: "Sadece sayısal değer (örn: 15000.50)" }
    ];
    setEditingType(type);
    setForm(type
      ? { name: type.name, description: type.description, extraction_fields: type.extraction_fields || [], company_id: company.id, company_name: company.name, main_category: type.main_category, extracted_name_source: type.extracted_name_source || null }
      : { name: '', description: '', extraction_fields: defaultFields, company_id: company.id, company_name: company.name, main_category: null, extracted_name_source: null }
    );
    setShowTypeModal(true);
  };

  const suggestMainCategory = async () => {
    if (!form.name) {
      toast.error('Poliçe türü adı gerekli');
      return;
    }
    setSuggestingCategory(true);
    try {
      const res = await base44.functions.invoke('suggestMainCategory', { policyTypeName: form.name });
      setForm(f => ({ ...f, main_category: res.data.suggested }));
      toast.success('Kategori önerildi');
    } catch (e) {
      toast.error('Öneri alınamadı');
    } finally {
      setSuggestingCategory(false);
    }
  };

  const openMergeModal = (company) => {
    setMergeCompanyId(company.id);
    setMergeFrom(null);
    setMergeTo(null);
    setShowMergeModal(true);
  };

  const openAiMergeModal = async (company) => {
    setAiMergeCompanyId(company.id);
    setAiMergePreview(null);
    setShowAiMergeModal(true);
    setAiMergeLoading(true);
    try {
      const res = await base44.functions.invoke('mergeSimilarPolicyTypes', { company_id: company.id, dry_run: true });
      setAiMergePreview(res.data);
    } catch (e) {
      toast.error('AI analizi başarısız: ' + e.message);
      setShowAiMergeModal(false);
    } finally {
      setAiMergeLoading(false);
    }
  };

  const applyAiMerge = async () => {
    setAiMergeApplying(true);
    try {
      await base44.functions.invoke('mergeSimilarPolicyTypes', { company_id: aiMergeCompanyId, dry_run: false });
      toast.success('Benzer türler başarıyla birleştirildi!');
      setShowAiMergeModal(false);
      loadData();
    } catch (e) {
      toast.error('Birleştirme başarısız: ' + e.message);
    } finally {
      setAiMergeApplying(false);
    }
  };

  const saveCompany = async () => {
    if (!form.name) return toast.error('Şirket adı gerekli');
    if (editingCompany) {
      await base44.entities.Company.update(editingCompany.id, form);
      toast.success('Şirket güncellendi');
    } else {
      await base44.entities.Company.create(form);
      toast.success('Şirket eklendi');
    }
    setShowCompanyModal(false);
    loadData();
  };

  const saveType = async () => {
    if (!form.name) return toast.error('Poliçe türü adı gerekli');
    const typeData = {
      name: form.name,
      description: form.description,
      company_id: form.company_id,
      company_name: form.company_name,
      main_category: form.main_category,
      extraction_fields: form.extraction_fields,
      extracted_name_source: form.extracted_name_source || null
    };
    if (editingType) {
      await base44.entities.PolicyType.update(editingType.id, typeData);
      toast.success('Poliçe türü güncellendi');
    } else {
      await base44.entities.PolicyType.create(typeData);
      toast.success('Poliçe türü eklendi');
    }
    setShowTypeModal(false);
    loadData();
  };

  const handleMerge = async () => {
    if (!mergeFrom || !mergeTo) {
      toast.error('Birleştirilecek iki türü seçin');
      return;
    }
    try {
      await base44.functions.invoke('mergePolicyTypes', {
        from_policy_type_id: mergeFrom,
        to_policy_type_id: mergeTo
      });
      toast.success('Poliçe türleri birleştirildi');
      setShowMergeModal(false);
      loadData();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const deleteCompany = async (id) => {
    if (!confirm('Şirketi silmek istediğinize emin misiniz?')) return;
    await base44.entities.Company.delete(id);
    toast.success('Silindi');
    loadData();
  };

  const deleteType = async (id) => {
    if (!confirm('Poliçe türünü silmek istediğinize emin misiniz?')) return;
    await base44.entities.PolicyType.delete(id);
    toast.success('Silindi');
    loadData();
  };

  const definedZeyilTypes = new Set(
    Object.entries(zeyilTypes || {}).flatMap(([mainType, aliases = []]) => [mainType, ...(aliases || [])])
      .map(value => String(value).trim().toLocaleLowerCase('tr-TR'))
      .filter(Boolean)
  );

  const getUniqueTemplatesByNumber = (templates) => {
    const uniqueMap = new Map();
    for (const template of templates) {
      const key = template.template_number || template.id;
      if (!uniqueMap.has(key)) uniqueMap.set(key, template);
    }
    return Array.from(uniqueMap.values());
  };

  const detectedTypes = Array.from(
    policyRecords.reduce((acc, record) => {
      const candidateValue = record.zeyil_type || record.extracted_data?.police_zeyil_adi || '';
      const rawValue = String(candidateValue).trim();
      const normalizedValue = rawValue.toLocaleLowerCase('tr-TR');
      if (!rawValue || definedZeyilTypes.has(normalizedValue)) return acc;

      const existing = acc.get(normalizedValue) || {
        id: normalizedValue,
        value: rawValue,
        count: 0,
        examples: []
      };
      existing.count += 1;
      const example = record.file_name || record.company_name || '';
      if (example && existing.examples.length < 2 && !existing.examples.includes(example)) {
        existing.examples.push(example);
      }
      acc.set(normalizedValue, existing);
      return acc;
    }, new Map()).values()
  ).sort((a, b) => a.value.localeCompare(b.value, 'tr'));

  const handleMergeCompanies = async () => {
    if (!mergeFromCompany || !mergeToCompany) {
      toast.error('Her iki şirketi de seçin');
      return;
    }
    try {
      await base44.functions.invoke('mergeCompanyDuplicates', {
        from_company_id: mergeFromCompany,
        to_company_id: mergeToCompany
      });
      toast.success('Şirketler birleştirildi');
      setShowDuplicatesModal(false);
      setMergeFromCompany(null);
      setMergeToCompany(null);
      loadData();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-3 md:p-6 space-y-4 md:space-y-6 max-w-[1600px] mx-auto">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-lg md:text-2xl font-bold">Şirketler & Poliçe Türleri</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5 md:mt-1">Şirket, poliçe türü ve ana tür yapılandırması</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {duplicates.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setShowDuplicatesModal(true)} className="border-amber-200 text-amber-700 hover:bg-amber-50 text-xs">
              ⚠️ {duplicates.length} çift
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={async () => {
            const usedTemplates = new Set(policyRecords.map(r => r.used_template_number).filter(Boolean));
            const existingTemplates = new Set(policyTemplates.map(t => t.template_number));
            const missing = Array.from(usedTemplates).filter(tn => !existingTemplates.has(tn));
            
            const normalizeText = (value = '') => String(value).trim().toLowerCase()
              .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
              .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
              .replace(/[^a-z0-9]/g, '');

            let createdCount = 0;
            let mergedCount = 0;

            for (const tn of missing) {
              const sample = policyRecords.find(r => r.used_template_number === tn);
              if (sample) {
                const sampleDescNorm = normalizeText(sample.extracted_data?.description);
                // Şirket ve açıklamaya göre zaten var olan şablonları bul
                const existingForDesc = policyTemplates.find(t => 
                  t.company_id === sample.company_id && 
                  normalizeText(t.extracted_data?.description) === sampleDescNorm
                );

                if (existingForDesc) {
                  // Aynı açıklamaya sahip bir şablon zaten var! Yeni şablon oluşturmak yerine, bu kaydı mevcut şablona geçir.
                  await base44.functions.invoke('mergeTemplatesForIssue', {
                    company_id: sample.company_id,
                    description: sample.extracted_data?.description,
                    templates: [existingForDesc.template_number, tn] // tn eksik olan şablon, existing olan korunacak
                  }).catch(() => {});
                  mergedCount++;
                } else {
                  // Aynı açıklamada şablon yok, güvenle oluşturabiliriz
                  await base44.entities.PolicyTemplate.create({
                    company_id: sample.company_id,
                    company_name: sample.company_name,
                    policy_type_id: sample.policy_type_id || null,
                    policy_type_name: sample.policy_type_name || null,
                    template_number: tn,
                    file_url: sample.file_url || null,
                    extracted_data: sample.extracted_data || {},
                    document_type: sample.document_type || (tn.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe'),
                    zeyil_type: sample.zeyil_type || (tn.includes('-ZEYIL-') ? (sample.extracted_data?.police_zeyil_adi && sample.extracted_data?.police_zeyil_adi.toLowerCase() !== 'poliçe' ? sample.extracted_data.police_zeyil_adi : 'Zeyil') : null)
                  });
                  createdCount++;
                }
              }
            }
            toast.success(`${createdCount} eksik şablon oluşturuldu, ${mergedCount} tanesi mevcut şablonlara bağlandı.`);
            loadData();
          }} className="text-xs">
            🔧 Eksik Şablonları Kurtar
          </Button>
          <Button size="sm" variant="outline" onClick={async () => {
            if (!window.confirm("Kullanılmayan (0 poliçeli) tüm şablonları silmek istediğinize emin misiniz?")) return;
            const loadingId = toast.loading("Kullanılmayan şablonlar siliniyor...");
            try {
              const res = await base44.functions.invoke('deleteUnusedTemplates', {});
              toast.success(`${res.data?.templates_deleted || 0} adet kullanılmayan şablon başarıyla silindi.`, { id: loadingId });
              loadData();
            } catch (e) {
              toast.error("Hata: " + e.message, { id: loadingId });
            }
          }} className="text-xs text-red-600 border-red-200 hover:bg-red-50">
            <Trash2 className="w-4 h-4 mr-1" /> Boş Şablonları Temizle
          </Button>
          <Button size="sm" variant="outline" onClick={async () => {
            if (!window.confirm("Şablonlardaki 'TEMP-' öneklerini silmek istediğinize emin misiniz?")) return;
            const loadingId = toast.loading("TEMP- önekleri temizleniyor, işlem uzun sürebilir...");
            try {
              const res = await base44.functions.invoke('stripTempFromTemplates', {});
              toast.success(`${res.data?.updated || 0} şablondan TEMP öneki kaldırıldı.`, { id: loadingId });
              loadData();
            } catch (e) {
              toast.error("Hata: " + e.message, { id: loadingId });
            }
          }} className="text-xs text-blue-600 border-blue-200 hover:bg-blue-50">
            <Wand2 className="w-4 h-4 mr-1" /> TEMP- Öneklerini Temizle
          </Button>
          <Button size="sm" onClick={() => openCompanyModal()}>
            <Plus className="w-4 h-4 mr-1 md:mr-2" /> <span className="hidden sm:inline">Şirket Ekle</span><span className="sm:hidden">Ekle</span>
          </Button>
        </div>
      </div>

      <div className="space-y-3">
            {companies.length === 0 && (
              <div className="text-center py-16 text-muted-foreground">
                <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Henüz şirket eklenmemiş</p>
              </div>
            )}
            {[...companies].sort((a, b) => a.name.localeCompare(b.name, 'tr')).map(c => {
              const types = getPolicyTypesForCompany(c.id);
              const templateCount = getUniqueTemplatesByNumber(policyTemplates.filter(t => t.company_id === c.id)).length;
              const isExpanded = expandedCompany === c.id;
              return (
                <Card key={c.id} className="border-0 shadow-sm overflow-hidden">
                  <div
                    className="flex items-center justify-between p-3 md:p-5 cursor-pointer hover:bg-muted/20 transition-colors gap-2"
                    onClick={() => setExpandedCompany(isExpanded ? null : c.id)}
                  >
                    <div className="flex items-center gap-2 md:gap-4 min-w-0 flex-1">
                      <div className="w-9 h-9 md:w-12 md:h-12 rounded-xl bg-primary/10 flex items-center justify-center overflow-hidden shrink-0">
                        <CompanyLogo name={c.name} className="w-6 h-6 md:w-8 md:h-8" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-sm md:text-lg truncate">{c.name}</h3>
                          {c.code && <Badge variant="secondary" className="text-[10px] md:text-xs">{c.code}</Badge>}
                        </div>
                        <p className="text-[11px] md:text-sm text-muted-foreground mt-0.5 md:mt-1">{templateCount} şablon</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 md:gap-2 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        title={c.visible_to_all === false ? 'Kullanıcılara gizli' : 'Kullanıcılara görünür'}
                        onClick={async (e) => {
                          e.stopPropagation();
                          const newVal = c.visible_to_all === false ? true : false;
                          await base44.entities.Company.update(c.id, { visible_to_all: newVal });
                          toast.success(newVal ? `${c.name} artık görünür` : `${c.name} gizlendi`);
                          loadData();
                        }}
                      >
                        {c.visible_to_all === false ? <EyeOff className="w-4 h-4 text-muted-foreground" /> : <Eye className="w-4 h-4 text-emerald-500" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          openCompanyModal(c);
                        }}
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCompany(c.id);
                        }}
                        className="text-red-500 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                      {isExpanded ? <ChevronDown className="w-5 h-5 text-muted-foreground" /> : <ChevronRight className="w-5 h-5 text-muted-foreground" />}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-border bg-muted/10 p-4">
                      {policyTemplates.filter(t => t.company_id === c.id).length > 0 && (() => {
                        const companyTemplates = getUniqueTemplatesByNumber(policyTemplates.filter(t => t.company_id === c.id));
                        const policeTemplates = companyTemplates.filter(t => {
                          if (t.template_number && t.template_number.includes('-ZEYIL-')) return false;
                          const dt = t.document_type || (() => {
                            const raw = String(t.extracted_data?.police_zeyil_adi || '').trim().toLocaleLowerCase('tr-TR');
                            if (!raw) return null;
                            return raw === 'poliçe' ? 'Poliçe' : 'Zeyil';
                          })();
                          return !dt || dt === 'Poliçe';
                        });
                        const zeyilTemplates = companyTemplates.filter(t => {
                          if (t.template_number && t.template_number.includes('-ZEYIL-')) return true;
                          const dt = t.document_type || (() => {
                            const raw = String(t.extracted_data?.police_zeyil_adi || '').trim().toLocaleLowerCase('tr-TR');
                            if (!raw) return null;
                            return raw === 'poliçe' ? 'Poliçe' : 'Zeyil';
                          })();
                          return dt === 'Zeyil';
                        });
                        const colorMap = {
                          'DASK': { border: 'border-blue-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-blue-50', text: 'text-blue-900' },
                          'TRAFİK': { border: 'border-purple-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-purple-50', text: 'text-purple-900' },
                          'KONUT': { border: 'border-amber-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-amber-50', text: 'text-amber-900' },
                          'S.SAĞLIK': { border: 'border-emerald-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-emerald-50', text: 'text-emerald-900' },
                          'FK': { border: 'border-orange-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-orange-50', text: 'text-orange-900' },
                          'İŞYERİ': { border: 'border-rose-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-rose-50', text: 'text-rose-900' },
                        };
                        
                        const renderTemplateCard = (template) => {
                          const typeColor = colorMap[template.policy_type_name] || { border: 'border-slate-400', bg: 'bg-slate-100', hover: 'hover:bg-slate-200', text: 'text-slate-900' };
                              const matchedPolicyRecord = policyRecords.find(record => {
                                 if (record.company_id !== template.company_id) return false;
                                 if (template.template_number && record.used_template_number === template.template_number) return true;
                                 if (template.policy_type_id && record.policy_type_id === template.policy_type_id) {
                                   const templateDescription = String(template.extracted_data?.description || '').trim();
                                   const recordDescription = String(record.extracted_data?.description || '').trim();
                                   if (templateDescription && recordDescription && templateDescription === recordDescription) return true;
                                   const templateFileUrl = String(template.file_url || '').trim();
                                   const templateSourceUrl = String(record.template_file_url || '').trim();
                                   if (templateFileUrl && templateSourceUrl && templateFileUrl === templateSourceUrl) return true;
                                 }
                                 return false;
                               });
                              const effectiveDocumentType = template.document_type || matchedPolicyRecord?.document_type || null;
                              const effectiveZeyilType = template.zeyil_type || matchedPolicyRecord?.zeyil_type || null;
                              const inferredDocumentType = effectiveDocumentType || (() => {
                                const rawValue = String(template.extracted_data?.police_zeyil_adi || matchedPolicyRecord?.extracted_data?.police_zeyil_adi || '').trim().toLocaleLowerCase('tr-TR');
                                if (!rawValue) return null;
                                return rawValue === 'poliçe' ? 'Poliçe' : 'Zeyil';
                              })();
                              const inferredZeyilType = effectiveZeyilType || (inferredDocumentType === 'Zeyil'
                                ? (template.extracted_data?.police_zeyil_adi || matchedPolicyRecord?.extracted_data?.police_zeyil_adi || null)
                                : null);
                              const hasPolicyType = Boolean(template.policy_type_id);
                              const hasDocumentType = Boolean(inferredDocumentType);
                              const hasZeyilType = inferredDocumentType === 'Zeyil' ? Boolean(inferredZeyilType) : true;
                              const isComplete = hasPolicyType && hasDocumentType && hasZeyilType;
                              const templateRecordToOpen = matchedPolicyRecord
                                ? {
                                    ...matchedPolicyRecord,
                                    id: template.id,
                                    linked_policy_record_id: matchedPolicyRecord.id,
                                    file_url: template.file_url || matchedPolicyRecord.file_url,
                                    template_file_url: matchedPolicyRecord.template_file_url || template.file_url,
                                    extracted_data: Object.keys(template.extracted_data || {}).length > 0
                                      ? template.extracted_data
                                      : (matchedPolicyRecord.extracted_data || {}),
                                    ai_prompt: template.ai_prompt || matchedPolicyRecord.ai_prompt,
                                    document_type: template.document_type || matchedPolicyRecord.document_type,
                                    zeyil_type: template.zeyil_type || matchedPolicyRecord.zeyil_type,
                                    prim_sign: template.prim_sign || null,
                                    policy_type_id: template.policy_type_id || matchedPolicyRecord.policy_type_id,
                                    policy_type_name: template.policy_type_name || matchedPolicyRecord.policy_type_name,
                                    template_number: template.template_number,
                                    company_id: template.company_id || matchedPolicyRecord.company_id,
                                    company_name: template.company_name || matchedPolicyRecord.company_name
                                  }
                                : {
                                    ...template,
                                    policy_type_id: template.policy_type_id || matchedPolicyRecord?.policy_type_id,
                                    policy_type_name: template.policy_type_name || matchedPolicyRecord?.policy_type_name,
                                    document_type: template.document_type || matchedPolicyRecord?.document_type,
                                    zeyil_type: template.zeyil_type || matchedPolicyRecord?.zeyil_type,
                                    prim_sign: template.prim_sign || null,
                                    ai_prompt: template.ai_prompt || matchedPolicyRecord?.ai_prompt
                                  };

                              return (
                                <button
                                  key={template.id}
                                  type="button"
                                  onClick={() => setSelectedTemplateRecord(templateRecordToOpen)}
                                  className={`text-left rounded-xl border-2 p-4 shadow-sm transition-colors border-2 ${typeColor.border} ${typeColor.bg} ${typeColor.hover} ${!isComplete && 'opacity-50'}`}
                                >
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <p className={`font-medium text-sm break-words ${isComplete ? 'text-green-900' : 'text-red-900'}`}>{template.policy_type_name}</p>
                                    {template.template_number && (
                                      <span className={`inline-flex items-center rounded-sm border px-2.5 py-0.5 text-xs font-semibold ${isComplete ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                        {template.template_number}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium ${hasPolicyType ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                      Ana Tür: {(hasPolicyType ? (template.policy_type_name || 'Tanımsız') : 'Eksik')}
                                    </span>
                                    <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium ${hasDocumentType ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                      Belge Türü: {inferredDocumentType || 'Eksik'}
                                    </span>
                                    {inferredDocumentType === 'Zeyil' && (
                                      <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium ${inferredZeyilType ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                        Zeyil Türü: {inferredZeyilType || 'Eksik'}
                                      </span>
                                    )}
                                  </div>
                                  {template.extracted_data?.description && (
                                    <p className={`text-xs mt-2 break-words ${isComplete ? 'text-green-800' : 'text-red-800'}`}>{template.extracted_data.description}</p>
                                  )}
                                </button>
                              );
                        };
                        return (
                          <div className="space-y-4">
                            {(() => {
                              const colorPalette = [
                                { border: 'border-blue-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-blue-50' },
                                { border: 'border-red-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-red-50' },
                                { border: 'border-emerald-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-emerald-50' },
                                { border: 'border-amber-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-amber-50' },
                                { border: 'border-purple-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-purple-50' },
                                { border: 'border-cyan-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-cyan-50' },
                                { border: 'border-orange-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-orange-50' },
                                { border: 'border-pink-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-pink-50' },
                                { border: 'border-lime-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-lime-50' },
                                { border: 'border-slate-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-slate-50' },
                                { border: 'border-indigo-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-indigo-50' },
                                { border: 'border-rose-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-rose-50' },
                                { border: 'border-teal-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-teal-50' },
                                { border: 'border-fuchsia-500 border-l-8', bg: 'bg-white', hover: 'hover:bg-fuchsia-50' }
                              ];
                              
                              const typeColorMap = {};
                              const uniqueTypes = [...new Set(policyTypes.map(t => t.name))].filter(Boolean).sort();
                              uniqueTypes.forEach((type, idx) => {
                                typeColorMap[type] = colorPalette[idx % colorPalette.length];
                              });

                              const normalizeTemplateDescription = (value = '') => String(value).trim().toLocaleLowerCase('tr-TR');
                              const sortTemplatesByDescription = (templates) => [...templates].sort((a, b) => {
                                const typeCompare = String(a.policy_type_name || '').localeCompare(String(b.policy_type_name || ''), 'tr');
                                if (typeCompare !== 0) return typeCompare;
                                const descCompare = normalizeTemplateDescription(a.extracted_data?.description).localeCompare(normalizeTemplateDescription(b.extracted_data?.description), 'tr');
                                if (descCompare !== 0) return descCompare;
                                return String(a.template_number || '').localeCompare(String(b.template_number || ''), 'tr');
                              });
                              
                              const renderTemplateCardWithColor = (template) => {
                                const matchedPolicyRecord = policyRecords.find(record => {
                                   if (record.company_id !== template.company_id) return false;
                                   if (template.template_number && record.used_template_number === template.template_number) return true;
                                   if (template.policy_type_id && record.policy_type_id === template.policy_type_id) {
                                     const templateDescription = String(template.extracted_data?.description || '').trim();
                                     const recordDescription = String(record.extracted_data?.description || '').trim();
                                     if (templateDescription && recordDescription && templateDescription === recordDescription) return true;
                                     const templateFileUrl = String(template.file_url || '').trim();
                                     const templateSourceUrl = String(record.template_file_url || '').trim();
                                     if (templateFileUrl && templateSourceUrl && templateFileUrl === templateSourceUrl) return true;
                                   }
                                   return false;
                                 });
                                const effectivePolicyTypeName = template.policy_type_name || matchedPolicyRecord?.policy_type_name || null;
                                const color = typeColorMap[effectivePolicyTypeName] || colorPalette[0];
                                const effectiveDocumentType = template.document_type || matchedPolicyRecord?.document_type || null;
                                const effectiveZeyilType = template.zeyil_type || matchedPolicyRecord?.zeyil_type || null;
                                const inferredDocumentType = effectiveDocumentType || (() => {
                                  const rawValue = String(template.extracted_data?.police_zeyil_adi || matchedPolicyRecord?.extracted_data?.police_zeyil_adi || '').trim().toLocaleLowerCase('tr-TR');
                                  if (!rawValue) return null;
                                  return rawValue === 'poliçe' ? 'Poliçe' : 'Zeyil';
                                })();
                                const inferredZeyilType = effectiveZeyilType || (inferredDocumentType === 'Zeyil'
                                  ? (template.extracted_data?.police_zeyil_adi || matchedPolicyRecord?.extracted_data?.police_zeyil_adi || null)
                                  : null);
                                const hasPolicyType = Boolean(template.policy_type_id);
                                const hasDocumentType = Boolean(inferredDocumentType);
                                const hasZeyilType = inferredDocumentType === 'Zeyil' ? Boolean(inferredZeyilType) : true;
                                const isComplete = hasPolicyType && hasDocumentType && hasZeyilType;
                                const templateRecordToOpen = matchedPolicyRecord
                                  ? {
                                      ...matchedPolicyRecord,
                                      id: template.id,
                                      linked_policy_record_id: matchedPolicyRecord.id,
                                      file_url: template.file_url || matchedPolicyRecord.file_url,
                                      template_file_url: matchedPolicyRecord.template_file_url || template.file_url,
                                      extracted_data: Object.keys(template.extracted_data || {}).length > 0
                                        ? template.extracted_data
                                        : (matchedPolicyRecord.extracted_data || {}),
                                      ai_prompt: template.ai_prompt || matchedPolicyRecord.ai_prompt,
                                      document_type: template.document_type || matchedPolicyRecord.document_type,
                                      zeyil_type: template.zeyil_type || matchedPolicyRecord.zeyil_type,
                                      prim_sign: template.prim_sign || null,
                                      policy_type_id: template.policy_type_id || matchedPolicyRecord.policy_type_id,
                                      policy_type_name: template.policy_type_name || matchedPolicyRecord.policy_type_name,
                                      template_number: template.template_number,
                                      company_id: template.company_id || matchedPolicyRecord.company_id,
                                      company_name: template.company_name || matchedPolicyRecord.company_name
                                    }
                                  : {
                                      ...template,
                                      policy_type_id: template.policy_type_id || matchedPolicyRecord?.policy_type_id,
                                      policy_type_name: template.policy_type_name || matchedPolicyRecord?.policy_type_name,
                                      document_type: template.document_type || matchedPolicyRecord?.document_type,
                                      zeyil_type: template.zeyil_type || matchedPolicyRecord?.zeyil_type,
                                      prim_sign: template.prim_sign || null,
                                      ai_prompt: template.ai_prompt || matchedPolicyRecord?.ai_prompt
                                    };

                                return (
                                  <button
                                    key={template.id}
                                    type="button"
                                    onClick={() => setSelectedTemplateRecord(templateRecordToOpen)}
                                    className={`text-left rounded-xl border-2 p-4 shadow-sm transition-colors border-2 ${color.border} ${color.bg} ${color.hover} ${!isComplete && 'opacity-50'}`}
                                  >
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <p className={`font-medium text-sm break-words ${isComplete ? 'text-green-900' : 'text-red-900'}`}>{template.policy_type_name}</p>
                                      {template.template_number && (
                                        <div className="flex items-center gap-1 flex-wrap justify-end">
                                          <span className={`inline-flex items-center rounded-sm border px-2.5 py-0.5 text-xs font-semibold ${isComplete ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                            {template.template_number}
                                          </span>
                                          <span className="inline-flex items-center rounded-sm border border-slate-300 bg-white/70 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                            {policyRecords.filter(record => {
                                               if (record.company_id !== template.company_id) return false;
                                               if (template.template_number && record.used_template_number === template.template_number) return true;
                                               if (template.policy_type_id && record.policy_type_id === template.policy_type_id) {
                                                 const templateDescription = String(template.extracted_data?.description || '').trim();
                                                 const recordDescription = String(record.extracted_data?.description || '').trim();
                                                 if (templateDescription && recordDescription && templateDescription === recordDescription) return true;
                                                 const templateFileUrl = String(template.file_url || '').trim();
                                                 const templateSourceUrl = String(record.template_file_url || '').trim();
                                                 if (templateFileUrl && templateSourceUrl && templateFileUrl === templateSourceUrl) return true;
                                               }
                                               return false;
                                            }).length} poliçe
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium ${hasPolicyType ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                        Ana Tür: {(hasPolicyType ? (template.policy_type_name || 'Tanımsız') : 'Eksik')}
                                      </span>
                                      <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium ${hasDocumentType ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                        Belge Türü: {inferredDocumentType || 'Eksik'}
                                      </span>
                                      {inferredDocumentType === 'Zeyil' && (
                                        <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium ${inferredZeyilType ? 'border-green-300 bg-green-200 text-green-800' : 'border-red-300 bg-red-200 text-red-800'}`}>
                                          Zeyil Türü: {inferredZeyilType || 'Eksik'}
                                        </span>
                                      )}
                                    </div>
                                    {template.extracted_data?.description && (
                                      <p className={`text-xs mt-2 break-words ${isComplete ? 'text-green-800' : 'text-red-800'}`}>{template.extracted_data.description}</p>
                                    )}
                                  </button>
                                );
                              };
                              
                              return (
                                <>
                                  {policeTemplates.length > 0 && (
                                    <div className="mt-3 md:mt-4 pt-3 md:pt-4 border-t border-border">
                                      <h4 className="font-medium text-xs md:text-sm mb-2 md:mb-3 flex items-center gap-2">
                                        <Star className="w-4 h-4 text-green-500" /> Poliçe Şablonları
                                        <Badge variant="secondary" className="text-[10px]">{policeTemplates.length}</Badge>
                                      </h4>
                                      <div className="grid gap-2 md:gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                                        {sortTemplatesByDescription(getUniqueTemplatesByNumber(policeTemplates)).map(renderTemplateCardWithColor)}
                                      </div>
                                    </div>
                                  )}
                                  {zeyilTemplates.length > 0 && (
                                    <div className="mt-3 md:mt-4 pt-3 md:pt-4 border-t border-border">
                                      <h4 className="font-medium text-xs md:text-sm mb-2 md:mb-3 flex items-center gap-2">
                                        <Star className="w-4 h-4 text-amber-500" /> Zeyil Şablonları
                                        <Badge variant="secondary" className="text-[10px]">{zeyilTemplates.length}</Badge>
                                      </h4>
                                      <div className="grid gap-2 md:gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                                        {sortTemplatesByDescription(getUniqueTemplatesByNumber(zeyilTemplates)).map(renderTemplateCardWithColor)}
                                      </div>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

      {/* Company Modal */}
      <Dialog open={showCompanyModal} onOpenChange={setShowCompanyModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingCompany ? 'Şirket Düzenle' : 'Yeni Şirket'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Şirket Adı *</Label>
              <Input className="mt-1" value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Axa Sigorta" />
            </div>
            <div>
              <Label>Kısa Kod</Label>
              <Input className="mt-1" value={form.code || ''} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="AXA" />
            </div>
            <div>
              <Label>Logo URL</Label>
              <Input className="mt-1" value={form.logo_url || ''} onChange={e => setForm(f => ({ ...f, logo_url: e.target.value }))} placeholder="https://example.com/logo.png" />
              {form.logo_url && (
                <div className="mt-2 p-2 bg-muted/30 rounded-lg flex items-center justify-center h-16">
                  <img src={form.logo_url} alt="Logo" className="max-h-14 max-w-full object-contain" onError={() => {}} />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCompanyModal(false)}>İptal</Button>
            <Button onClick={saveCompany}>Kaydet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Policy Type Modal */}
      <Dialog open={showTypeModal} onOpenChange={setShowTypeModal}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingType ? 'Poliçe Türü Düzenle' : 'Yeni Poliçe Türü'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Poliçe Türü Adı *</Label>
              <Input className="mt-1" value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Kasko" />
            </div>
            <div>
              <Label>Açıklama</Label>
              <Input className="mt-1" value={form.description || ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Opsiyonel açıklama" />
            </div>
            <div>
              <Label className="block mb-2">Poliçe Adı Çekilecek Alan (extracted_name_source)</Label>
              <Select value={form.extracted_name_source || ''} onValueChange={v => setForm(f => ({ ...f, extracted_name_source: v || null }))}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Poliçe adı hangi field'dan gelecek?" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={null}>Seçilmemiş (PolicyType adını kullan)</SelectItem>
                  <SelectItem value="description">description</SelectItem>
                  <SelectItem value="policy_title">policy_title</SelectItem>
                  <SelectItem value="urun_adi">urun_adi</SelectItem>
                  <SelectItem value="ürün_adı">ürün_adı</SelectItem>
                  <SelectItem value="poliçe_adi">poliçe_adi</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-2">PDF'den çekilen veriler içinde poliçe adını hangi field'dan alacağını belirt.</p>
            </div>
            <div>
              <Label className="block mb-2 flex items-center justify-between">
                <span>Ana Kategori</span>
                <Button size="sm" variant="outline" onClick={suggestMainCategory} disabled={suggestingCategory} className="h-7 text-xs gap-1">
                  {suggestingCategory ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
                  Öner
                </Button>
              </Label>
              <Select value={form.main_category || ''} onValueChange={v => setForm(f => ({ ...f, main_category: v || null }))}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Kategori seç" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={null}>Belirtilmemiş</SelectItem>
                  {Object.keys(mainCategories).map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="block mb-2">Veri Alanları (PDF'den çıkarılacak)</Label>
              <FieldEditor
                fields={form.extraction_fields || []}
                onChange={v => setForm(f => ({ ...f, extraction_fields: v }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTypeModal(false)}>İptal</Button>
            <Button onClick={saveType}>Kaydet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Merge Modal */}
      <Dialog open={showMergeModal} onOpenChange={setShowMergeModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Poliçe Türlerini Birleştir</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">İlk türü seçin (silinecek) ve hedef türü seçin (korunacak):</p>
            <div>
              <Label>Birleştirilecek Tür</Label>
              <Select value={mergeFrom || ''} onValueChange={setMergeFrom}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Silinecek tür" />
                </SelectTrigger>
                <SelectContent>
                  {policyTypes
                    .filter(pt => pt.company_id === mergeCompanyId && pt.id !== mergeTo)
                    .map(pt => <SelectItem key={pt.id} value={pt.id}>{pt.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Hedef Tür</Label>
              <Select value={mergeTo || ''} onValueChange={setMergeTo}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Korunacak tür" />
                </SelectTrigger>
                <SelectContent>
                  {policyTypes
                    .filter(pt => pt.company_id === mergeCompanyId && pt.id !== mergeFrom)
                    .map(pt => <SelectItem key={pt.id} value={pt.id}>{pt.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowMergeModal(false)}>İptal</Button>
            <Button onClick={handleMerge} className="bg-amber-600 hover:bg-amber-700">Birleştir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AI Merge Modal */}
      <Dialog open={showAiMergeModal} onOpenChange={setShowAiMergeModal}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-600" />
              AI ile Benzer Poliçe Türlerini Birleştir
            </DialogTitle>
          </DialogHeader>
          {aiMergeLoading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
              <p className="text-sm text-muted-foreground">AI benzer türler analiz ediyor...</p>
            </div>
          ) : aiMergePreview ? (
            <div className="space-y-4">
              {aiMergePreview.total_groups === 0 ? (
                <div className="text-center py-8">
                  <p className="text-green-600 font-medium">✓ Birleştirilecek benzer tür bulunamadı.</p>
                  <p className="text-sm text-muted-foreground mt-1">Bu şirketin poliçe türleri zaten temiz görünüyor.</p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    AI <strong>{aiMergePreview.total_groups} grup</strong> benzer poliçe türü tespit etti. Aşağıdaki birleştirmeler yapılacak:
                  </p>
                  <div className="space-y-3">
                    {aiMergePreview.merges.map((merge, i) => (
                      <div key={i} className="p-3 border border-purple-100 rounded-lg bg-purple-50/50">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-bold text-purple-700 uppercase">Korunacak</span>
                          <span className="text-sm font-medium">{merge.keep.name}</span>
                          {merge.keep.main_type && <span className="text-xs font-semibold text-yellow-600 bg-yellow-100 px-2 py-0.5 rounded">{merge.keep.main_type}</span>}
                        </div>
                        <div className="space-y-1">
                          {merge.remove.map((r, j) => (
                            <div key={j} className="flex items-center gap-2 text-xs text-muted-foreground">
                              <ArrowRight className="w-3 h-3 text-red-400 shrink-0" />
                              <span className="line-through text-red-500">{r.name}</span>
                              <span className="text-muted-foreground">silinecek, kayıtları aktarılacak</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground bg-amber-50 border border-amber-100 rounded p-2">
                    ⚠️ Bu işlem geri alınamaz. Silinen türlere ait tüm poliçe kayıtları, korunan türe aktarılacaktır.
                  </p>
                </>
              )}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAiMergeModal(false)}>İptal</Button>
            {aiMergePreview?.total_groups > 0 && (
              <Button onClick={applyAiMerge} disabled={aiMergeApplying} className="bg-purple-600 hover:bg-purple-700 text-white">
                {aiMergeApplying ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Sparkles className="w-4 h-4 mr-2" />}
                Uygula ve Birleştir
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Category Assignment Modal */}
      <Dialog open={showAssignCategoryModal} onOpenChange={setShowAssignCategoryModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ana Tür Ata</DialogTitle>
          </DialogHeader>
          {categoryAssignmentType && (
            <div className="space-y-4">
              <div className="p-3 bg-muted/30 rounded-lg">
                <p className="text-sm font-medium">{categoryAssignmentType.name}</p>
                <p className="text-xs text-muted-foreground mt-1">{categoryAssignmentType.company_name}</p>
              </div>
              <div>
                <Label className="text-sm font-medium mb-2 block">Ana Türü Seçin</Label>
                <Select 
                  value={categoryAssignmentType.main_category || ''} 
                  onValueChange={async (v) => {
                    if (v) {
                      await base44.entities.PolicyType.update(categoryAssignmentType.id, { main_category: v });
                      toast.success('Ana tür atandı');
                      setShowAssignCategoryModal(false);
                      loadData();
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Kategori seç" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.keys(mainCategories).length === 0 ? (
                      <div className="p-2 text-xs text-muted-foreground text-center">
                        Önce global ana türleri tanımlayın
                      </div>
                    ) : (
                      Object.keys(mainCategories).map(cat => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAssignCategoryModal(false)}>İptal</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Companies Modal */}
      <Dialog open={showDuplicatesModal} onOpenChange={setShowDuplicatesModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>⚠️ Çift Kayıtlar Tespit Edildi</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Bu şirketler benzer isimlerle çift kayıtlı. Birini silebilirsiniz:</p>
            {duplicates.map((dup, idx) => {
              const companyIds = dup.companies.map(c => c.id);
              return (
                <div key={idx} className="p-3 border border-amber-200 rounded-lg bg-amber-50">
                  <div className="space-y-2">
                    {dup.companies.map((c, i) => (
                      <div key={i} className="text-sm">
                        <p className="font-medium">{c.name}</p>
                        <p className="text-xs text-muted-foreground">{c.types} tür, {c.records} poliçe</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 space-y-2">
                    <div>
                      <Label className="text-xs">Silinecek Şirket</Label>
                      <Select value={mergeFromCompany || ''} onValueChange={setMergeFromCompany}>
                        <SelectTrigger className="mt-1 h-8 text-sm">
                          <SelectValue placeholder="Seç" />
                        </SelectTrigger>
                        <SelectContent>
                          {dup.companies.map(c => (
                            <SelectItem key={c.id} value={c.id}>{c.name} ({c.types} tür)</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Korunacak Şirket</Label>
                      <Select value={mergeToCompany || ''} onValueChange={setMergeToCompany}>
                        <SelectTrigger className="mt-1 h-8 text-sm">
                          <SelectValue placeholder="Seç" />
                        </SelectTrigger>
                        <SelectContent>
                          {dup.companies.map(c => (
                            <SelectItem key={c.id} value={c.id}>{c.name} ({c.types} tür)</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button onClick={handleMergeCompanies} className="w-full mt-2 bg-amber-600 hover:bg-amber-700">
                      Birleştir
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDuplicatesModal(false)}>Kapat</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedTemplateRecord && (
        <PolicyDetailModal
          record={selectedTemplateRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={mainCategories}
          isTemplateMode={true}
          onClose={() => { setSelectedTemplateRecord(null); loadData(); }}
          onRefresh={refreshTemplatesOnly}
        />
      )}

      {selectedPolicyRecord && (
        <PolicyDetailModal
          record={selectedPolicyRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={mainCategories}
          onClose={() => setSelectedPolicyRecord(null)}
          onRefresh={loadData}
        />
      )}
    </div>
  );
}