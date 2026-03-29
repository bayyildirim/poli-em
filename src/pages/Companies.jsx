import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, Building2, Trash2, Pencil, ChevronDown, ChevronRight, Tag, Settings2, Wand2, Loader2, Sparkles, ArrowRight, AlertCircle, Star } from 'lucide-react';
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

const COMPANY_LOGOS = {
  'AKSIGORTA': 'aksigorta.com.tr',
  'ALLIANZ': 'allianz.com.tr',
  'ANADOLU': 'anadolusigorta.com.tr',
  'ANKARA': 'ankarasigorta.com.tr',
  'AXA': 'axasigorta.com.tr',
  'CORPUS': 'corpussigorta.com.tr',
  'DOGA': 'dogasigorta.com',
  'HDI': 'hdisigorta.com.tr',
  'HEPIYI': 'hepiyi.com.tr',
  'KORU': 'korusigorta.com.tr',
  'MAGDEBURGER': 'magdeburger.com.tr',
  'MAPFRE': 'mapfre.com.tr',
  'SOMPO': 'somposigorta.com.tr',
  'TURKIYE': 'https://media.base44.com/images/public/69c2ce2cf8e636f77b0b3d3d/b5cee7e4b_image.png',
  'NEOVA': 'neova.com.tr',
  'RAY': 'https://www.raysigorta.com.tr/assets/img/logo.svg',
  'ZURICH': 'https://media.base44.com/images/public/69c2ce2cf8e636f77b0b3d3d/c245a6771_image.png',
  'QUICK': 'quicksigorta.com',
  'ETHICA': 'ethicasigorta.com.tr',
  'GROUPAMA': 'groupama.com.tr',
  'BEREKET': 'bereketsigorta.com.tr',
  'GULF': 'gulfsigorta.com.tr',
  'ORIENT': 'orientsigorta.com.tr',
  'TURK NIPPON': 'turknippon.com',
  'EUREKO': 'eurekosigorta.com.tr',
  'GENERALI': 'generali.com.tr',
  'ACIBADEM': 'bupasigorta.com.tr',
  'BUPA': 'bupasigorta.com.tr',
  'SEKER': 'sekersigorta.com.tr',
  'UNICO': 'unicosigorta.com.tr',
  'AREX': 'arexsigorta.com.tr',
  'AVEA': 'aveasigorta.com.tr',
  'DOGAS': 'dogasigorta.com',
  'DEMIR': 'demirsigorta.com.tr',
  'ARKAS': 'arkassigorta.com.tr',
  'REFERANS': 'referanssigorta.net'
};

const normalizeStr = (str) => {
  return str.toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I')
    .replace(/I/g, 'I')
    .replace(/Ö/g, 'O')
    .replace(/Ü/g, 'U')
    .replace(/Ş/g, 'S')
    .replace(/Ç/g, 'C')
    .replace(/Ğ/g, 'G')
    .replace(' SİGORTA', '')
    .replace(' SIGORTA', '')
    .replace(' A.Ş.', '')
    .replace(' A.S.', '')
    .trim();
};

const getCompanyLogoInfo = (name) => {
  if (!name) return null;
  const normalizedName = normalizeStr(name);
  
  for (const [key, value] of Object.entries(COMPANY_LOGOS)) {
    if (normalizedName.includes(key)) {
      return value;
    }
  }
  return null;
};

function CompanyLogo({ name }) {
  const [errorLevel, setErrorLevel] = useState(0);
  const info = getCompanyLogoInfo(name);

  if (!info || errorLevel >= 2) {
    return <Building2 className="w-4 h-4 text-primary" />;
  }

  const isUrl = info.startsWith('http');
  if (isUrl && errorLevel > 0) {
    return <Building2 className="w-4 h-4 text-primary" />;
  }

  // Use Clearbit first (higher quality but blocked by adblockers), then fallback to Google Favicons
  const logoUrl = isUrl ? info : (errorLevel === 0 
    ? `https://logo.clearbit.com/${info}`
    : `https://www.google.com/s2/favicons?domain=${info}&sz=128`);

  return (
    <img 
      src={logoUrl} 
      alt={name} 
      className="w-full h-full object-contain p-0.5 rounded-lg" 
      onError={() => setErrorLevel(prev => prev + 1)} 
    />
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
  const [zeyilTypes, setZeyilTypes] = useState(['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği']);
  const [showAssignCategoryModal, setShowAssignCategoryModal] = useState(false);
  const [categoryAssignmentType, setCategoryAssignmentType] = useState(null);
  const [policyRecords, setPolicyRecords] = useState([]);
  const [policyTemplates, setPolicyTemplates] = useState([]);
  const [selectedTemplateRecord, setSelectedTemplateRecord] = useState(null);

  const loadData = async () => {
    const [c, pt, pr, tmpls, userSettings] = await Promise.all([
      base44.entities.Company.list(),
      base44.entities.PolicyType.list(),
      base44.entities.PolicyRecord.list('', 10000),
      base44.entities.PolicyTemplate.list(),
      loadMainCategoriesAndZeyils(),
    ]);

    let finalTemplates = tmpls;
    const oldTemplates = pr.filter(r => r.is_approved_template);
    if (oldTemplates.length > 0) {
      for (const old of oldTemplates) {
        if (!tmpls.find(t => t.template_number === old.template_number)) {
          await base44.entities.PolicyTemplate.create({
            company_id: old.company_id,
            company_name: old.company_name,
            policy_type_id: old.policy_type_id,
            policy_type_name: old.policy_type_name,
            template_number: old.template_number,
            file_url: old.template_file_url || old.file_url,
            extracted_data: old.extracted_data,
            ai_prompt: old.ai_prompt
          });
        }
        await base44.entities.PolicyRecord.update(old.id, { is_approved_template: false });
      }
      finalTemplates = await base44.entities.PolicyTemplate.list();
    }

    setCompanies(c);
    setPolicyTypes(pt);
    setPolicyRecords(pr);
    setPolicyTemplates(finalTemplates);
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
      let zt = ['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği'];
      
      for (const setting of settings) {
        if ((setting.page === 'policies' || setting.page === 'companies')) {
          if (setting.type_groups) { try { tg = JSON.parse(setting.type_groups); } catch(e){} }
          if (setting.zeyil_types) { try { zt = JSON.parse(setting.zeyil_types); } catch(e){} }
        }
      }
      return { typeGroups: tg, zeyilTypes: zt };
    } catch (e) {
      console.error('Error loading settings:', e);
    }
    return { typeGroups: {}, zeyilTypes: ['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği'] };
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
            zeyil_types: JSON.stringify(newTypes) 
          });
        }
      } else {
        await base44.entities.UserSettings.create({ 
          user_email: user.email, 
          page: 'companies', 
          zeyil_types: JSON.stringify(newTypes) 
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
    const typeMap = new Map(); // policy_type_id -> { type, displayName, firstRecord }
    
    // Collect unique policy types from records
    for (const record of policyRecords) {
      if (record.company_id === companyId && record.policy_type_id) {
        if (!typeMap.has(record.policy_type_id)) {
          const type = policyTypes.find(pt => pt.id === record.policy_type_id);
          if (type && type.extracted_name_source && record.extracted_data) {
            // Sadece extracted_name_source varsa ve extracted_data'da değer varsa ekle
            const sourceValue = record.extracted_data[type.extracted_name_source];
            if (sourceValue) {
              typeMap.set(record.policy_type_id, { type, displayName: sourceValue, firstRecord: record });
            }
          }
        }
      }
    }

    // Build result array
    const result = Array.from(typeMap.values()).map(item => ({
      ...item.type,
      display_name: item.displayName,
      description: item.firstRecord?.extracted_data?.description || item.type.description || ''
    }));

    return result.sort((a, b) => a.display_name.localeCompare(b.display_name, 'tr'));
  };

  useEffect(() => { loadData(); }, []);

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
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Şirketler & Poliçe Türleri</h1>
          <p className="text-muted-foreground text-sm mt-1">Şirket, poliçe türü ve ana tür yapılandırması</p>
        </div>
        <div className="flex gap-2">
          {duplicates.length > 0 && (
            <Button variant="outline" onClick={() => setShowDuplicatesModal(true)} className="border-amber-200 text-amber-700 hover:bg-amber-50">
              ⚠️ {duplicates.length} çift kayıt tespit edildi
            </Button>
          )}
          <Button variant="outline" onClick={() => { setShowCategoryManager(!showCategoryManager); setShowZeyilManager(false); }}>
            ⚙️ Ana Türleri Yönet
          </Button>
          <Button variant="outline" onClick={() => { setShowZeyilManager(!showZeyilManager); setShowCategoryManager(false); }}>
            ⚙️ Poliçe/Zeyil Tanımları
          </Button>
          <Button onClick={() => openCompanyModal()}>
            <Plus className="w-4 h-4 mr-2" /> Şirket Ekle
          </Button>
        </div>
      </div>

      {showCategoryManager && (
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader>
            <CardTitle className="text-base">Ana Türler Yönetimi (Global)</CardTitle>
          </CardHeader>
          <CardContent>
            <MainCategoryManager
              mainCategories={mainCategories}
              allPolicyTypes={policyTypes}
              onCategoriesChange={saveMainCategories}
            />
          </CardContent>
        </Card>
      )}

      {showZeyilManager && (
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader>
            <CardTitle className="text-base">Poliçe/Zeyil Tanımları (Global)</CardTitle>
          </CardHeader>
          <CardContent>
            <ZeyilTypeManager
              zeyilTypes={zeyilTypes}
              onTypesChange={saveZeyilTypes}
            />
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {companies.length === 0 && (
          <div className="text-center py-16 text-muted-foreground">
            <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>Henüz şirket eklenmemiş</p>
          </div>
        )}
        {[...companies].sort((a, b) => a.name.localeCompare(b.name, 'tr')).map(c => {
          const types = getPolicyTypesForCompany(c.id);
          const isExpanded = expandedCompany === c.id;
          return (
            <Card key={c.id} className="border-0 shadow-sm overflow-hidden">
              <div
                className="flex items-center gap-3 px-5 py-4 cursor-pointer hover:bg-muted/30 transition-colors"
                onClick={() => setExpandedCompany(isExpanded ? null : c.id)}
              >
                <div className="w-9 h-9 rounded-xl bg-primary/5 flex items-center justify-center shrink-0 overflow-hidden border border-primary/10">
                  <CompanyLogo name={c.name} />
                </div>
                <div className="flex-1">
                  <p className="font-semibold">{c.name}</p>
                  {c.code && <p className="text-xs text-muted-foreground">{c.code}</p>}
                </div>
                <Button variant="ghost" size="icon" onClick={e => { e.stopPropagation(); openCompanyModal(c); }}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={e => { e.stopPropagation(); deleteCompany(c.id); }} className="text-red-500">
                  <Trash2 className="w-4 h-4" />
                </Button>
                {isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
              </div>

              {isExpanded && (
                <div className="border-t border-border px-5 py-4 space-y-6 bg-muted/10">
                  {/* Referans Şablonlar */}
                  {(() => {
                    const templates = policyTemplates.filter(t => t.company_id === c.id);
                    if (templates.length > 0) {
                      return (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-semibold text-amber-700 flex items-center gap-1.5">
                              <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                              Referans Şablonlar
                            </h4>
                            <Badge variant="secondary" className="bg-amber-100 text-amber-800 border-amber-200">{templates.length}</Badge>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {templates.map(tmpl => (
                              <div 
                                key={tmpl.id} 
                                className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl flex items-start justify-between gap-3 shadow-sm cursor-pointer hover:border-amber-400 hover:bg-amber-100/50 transition-colors"
                                onClick={() => setSelectedTemplateRecord(tmpl)}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-medium text-sm truncate text-amber-900" title={tmpl.extracted_data?.description || tmpl.file_name}>
                                    {tmpl.template_number ? <span className="font-bold mr-1">{tmpl.template_number} -</span> : ''}
                                    {tmpl.extracted_data?.description || tmpl.file_name}
                                  </p>
                                  <p className="text-xs text-amber-700/70 mt-0.5 truncate">
                                    {tmpl.policy_type_name || 'Tür Belirtilmemiş'}
                                  </p>
                                </div>
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50 shrink-0"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    if (confirm('Bu referans şablonu tamamen silmek istediğinize emin misiniz?')) {
                                      try {
                                        await base44.entities.PolicyTemplate.delete(tmpl.id);
                                        loadData();
                                        toast.success('Şablon silindi');
                                      } catch (err) {
                                        toast.error('Hata: ' + err.message);
                                      }
                                    }
                                  }}
                                  title="Şablonu Sil"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* PDF'den çekilen Poliçe Türleri */}
                  <div>
                    {types.length > 1 && (
                      <div className="flex gap-2 mb-3">
                        <Button size="sm" variant="outline" onClick={() => openMergeModal(c)}>
                          Birleştir
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => openAiMergeModal(c)} className="border-purple-200 text-purple-700 hover:bg-purple-50">
                          <Sparkles className="w-3.5 h-3.5 mr-1.5" /> AI ile Temizle
                        </Button>
                      </div>
                    )}
                    {types.length === 0 && (
                      <p className="text-sm text-muted-foreground py-4 text-center">Bu şirket için PDF kaydı yok</p>
                    )}
                    {types.map(pt => (
                       <div 
                         key={pt.id}
                         draggable={!pt.main_category}
                         onDragStart={(e) => {
                           e.dataTransfer.effectAllowed = 'move';
                           e.dataTransfer.setData('typeId', pt.id);
                           e.dataTransfer.setData('typeName', pt.display_name || pt.name);
                         }}
                         className={`flex items-stretch gap-3 p-3 bg-card rounded-xl border transition-all ${
                           pt.main_category 
                             ? 'border-primary/30 bg-primary/5' 
                             : 'border-border cursor-move hover:shadow-md hover:border-amber-300'
                         }`}>
                        <div className="relative">
                          <Tag className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                          {!pt.main_category && (
                            <AlertCircle className="absolute -top-1 -right-1 w-3.5 h-3.5 text-amber-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <p className="font-medium whitespace-pre-wrap break-words">{pt.display_name || pt.name}</p>
                              {pt.description && <p className="text-xs text-muted-foreground mt-0.5">{pt.description}</p>}
                            </div>
                            {pt.main_category && (
                              <Badge className="mt-1 bg-green-100 text-green-700 text-xs shrink-0">{pt.main_category}</Badge>
                            )}
                          </div>
                          {pt.extraction_fields?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {pt.extraction_fields.map(f => (
                                <Badge key={f.key} variant="secondary" className="text-xs">{f.label}</Badge>
                              ))}
                            </div>
                          )}
                          {!pt.main_category && (
                            <Button 
                              size="sm" 
                              variant="outline" 
                              className="mt-2 text-amber-600 border-amber-200 hover:bg-amber-50 h-7 text-xs"
                              onClick={() => { setCategoryAssignmentType(pt); setShowAssignCategoryModal(true); }}
                            >
                              <Plus className="w-3 h-3 mr-1" /> Ana Tür Ata
                            </Button>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openTypeModal(c, pt)}>
                            <Settings2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" onClick={() => deleteType(pt.id)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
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
          onClose={() => setSelectedTemplateRecord(null)}
          onRefresh={loadData}
        />
      )}
    </div>
  );
}