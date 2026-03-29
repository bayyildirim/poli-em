import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { FileText, ExternalLink, Pencil, Check, X, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const ZEYIL_OPTIONS = ['Poliçe', 'İptal', 'Plaka Değişikliği', 'Adres Değişikliği', 'Bedel Değişikliği', 'Vade Değişikliği', 'Tecdit', 'Sigortalı Değişikliği'];

export default function PolicyDetailModal({ record: initialRecord, policyTypes, companies = [], onClose, onRefresh }) {
  const [record, setRecord] = useState(initialRecord);
  const [isUpdatingType, setIsUpdatingType] = useState(false);
  const [editingZeyil, setEditingZeyil] = useState(false);
  const [zeyilValue, setZeyilValue] = useState(record.extracted_data?.police_zeyil_adi || '');
  const [savingZeyil, setSavingZeyil] = useState(false);
  
  const [showNewTypeForm, setShowNewTypeForm] = useState(!initialRecord.policy_type_id);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [isCreatingType, setIsCreatingType] = useState(false);

  const [editingField, setEditingField] = useState(null);
  const [fieldValues, setFieldValues] = useState(record.extracted_data || {});

  const handleSaveFieldValue = async (key) => {
    try {
      const newData = { ...record.extracted_data, [key]: fieldValues[key] };
      await base44.entities.PolicyRecord.update(record.id, { extracted_data: newData });
      setRecord({ ...record, extracted_data: newData });
      setEditingField(null);
      toast.success('Veri güncellendi');
      if (onRefresh) onRefresh();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    }
  };

  const handleSaveZeyil = async () => {
    setSavingZeyil(true);
    try {
      const newData = { ...record.extracted_data, police_zeyil_adi: zeyilValue.trim() || null };
      await base44.entities.PolicyRecord.update(record.id, { extracted_data: newData });
      setRecord({ ...record, extracted_data: newData });
      setEditingZeyil(false);
      toast.success('Poliçe/Zeyil güncellendi');
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setSavingZeyil(false);
    }
  };

  const policyType = policyTypes.find(p => p.id === record.policy_type_id);
  const fields = policyType?.extraction_fields || [];
  const policeNoVariants = ['yenileme_no', 'zeyil_no', 'ürün_no', 'policeno', 'yenileme', 'zeyil', 'ürünno'];

  const labelMap = {
    company_name: 'Şirket',
    policy_type_name: 'Ana Tür',
    police_zeyil_adi: 'Poliçe/Zeyil',
    baslangic_tarihi: 'Başlangıç',
    başlangıç_tarihi: 'Başlangıç',
    bitis_tarihi: 'Bitiş',
    bitiş_tarihi: 'Bitiş',
    adi_soyadi: 'Sigortalı',
    adı_soyadı: 'Sigortalı',
    sigortali_adi: 'Sigortalı',
    sigortalı_adı: 'Sigortalı',
    police_no: 'Poliçe No',
    plaka: 'Plaka',
    arac_plaka: 'Plaka',
    araç_plaka: 'Plaka',
    brüt_prim: 'Brüt Prim',
    prim: 'Prim',
    düzenleme_tarihi: 'Düzenleme Tarihi',
    para_birimi: 'Para Birimi',
    kur: 'Kur',
  };

  const getFieldLabel = (key) => {
    if (policeNoVariants.includes(key.toLowerCase())) return 'Poliçe No';
    if (labelMap[key]) return labelMap[key];
    const f = fields.find(f => f.key === key);
    return f?.label || key;
  };

  const formatValue = (key, value) => {
    if (value == null) return <span className="text-muted-foreground/40">—</span>;
    const actualKey = policeNoVariants.includes(key.toLowerCase()) ? 'police_no' : key;
    const f = fields.find(f => f.key === actualKey);
    if (f?.type === 'currency') {
      return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(value);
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

  const fieldsToDisplay = [];
  if (policyType?.extraction_fields) {
    policyType.extraction_fields.forEach(f => {
      const actualKey = policeNoVariants.includes(f.key.toLowerCase()) ? 'police_no' : f.key;
      if (!fieldsToDisplay.find(x => x.key === actualKey)) {
        fieldsToDisplay.push({ key: actualKey, label: f.label || getFieldLabel(actualKey) });
      }
    });
  }
  if (record.extracted_data) {
    Object.keys(record.extracted_data).forEach(k => {
      const actualKey = policeNoVariants.includes(k.toLowerCase()) ? 'police_no' : k;
      if (!fieldsToDisplay.find(x => x.key === actualKey)) {
        fieldsToDisplay.push({ key: actualKey, label: getFieldLabel(actualKey) });
      }
    });
  }

  const [showPdf, setShowPdf] = useState(!initialRecord.policy_type_id);

  const handleCreateType = async () => {
    if (!newTypeName.trim()) {
      toast.error('Lütfen poliçe türü adını girin');
      return;
    }
    
    setIsCreatingType(true);
    try {
      let companyIdToUse = selectedCompanyId;
      let companyNameToUse = '';
      
      if (selectedCompanyId === 'new') {
        if (!newCompanyName.trim()) {
          toast.error('Lütfen yeni şirket adını girin');
          setIsCreatingType(false);
          return;
        }
        const newCompany = await base44.entities.Company.create({
          name: newCompanyName.trim().toUpperCase(),
          is_active: true
        });
        companyIdToUse = newCompany.id;
        companyNameToUse = newCompany.name;
      } else if (selectedCompanyId) {
        const c = companies.find(c => c.id === selectedCompanyId);
        companyNameToUse = c?.name || '';
      } else {
        toast.error('Lütfen bir şirket seçin veya oluşturun');
        setIsCreatingType(false);
        return;
      }

      // Standart alanlar
      const STANDARD_EXTRACTION_FIELDS = [
        { key: 'police_zeyil_adi', label: 'Poliçe/Zeyil Adı', type: 'text', extraction_hint: 'Bu belge normal bir poliçe mi, yoksa zeyilname/ek belge mi?', is_required: false },
        { key: 'baslangic_tarihi', label: 'Başlangıç Tarihi', type: 'date', extraction_hint: 'Poliçenin başlangıç tarihi', is_required: false },
        { key: 'düzenleme_tarihi', label: 'Düzenleme Tarihi', type: 'date', extraction_hint: 'Poliçenin düzenlenme/tanzim tarihi', is_required: false },
        { key: 'adi_soyadi', label: 'Adı Soyadı', type: 'text', extraction_hint: 'Sigortalının adı ve soyadı', is_required: false },
        { key: 'police_no', label: 'Poliçe No', type: 'text', extraction_hint: 'Poliçe numarası', is_required: false },
        { key: 'plaka', label: 'Plaka', type: 'text', extraction_hint: 'Araç plakası', is_required: false },
        { key: 'prim', label: 'Prim', type: 'currency', extraction_hint: 'Sigorta primi', is_required: false },
        { key: 'brüt_prim', label: 'Brüt Prim', type: 'currency', extraction_hint: 'Brüt sigorta primi', is_required: false }
      ];

      const newType = await base44.entities.PolicyType.create({
        name: newTypeName.trim(),
        company_id: companyIdToUse,
        company_name: companyNameToUse,
        extraction_fields: STANDARD_EXTRACTION_FIELDS
      });

      await base44.entities.PolicyRecord.update(record.id, {
        company_id: companyIdToUse,
        company_name: companyNameToUse,
        policy_type_id: newType.id,
        policy_type_name: newType.name,
        extraction_status: 'pending' // Yeniden çıkarması için pending'e çek
      });

      toast.success('Tür başarıyla oluşturuldu ve atandı. Veri çıkarımı arka planda başlatılacak.');
      if (onRefresh) onRefresh();
      onClose();

    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setIsCreatingType(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className={showPdf ? "max-w-6xl max-h-[90vh] overflow-hidden" : "max-w-2xl max-h-[80vh] overflow-y-auto"}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />
              Poliçe Detayı
            </div>
            {record.file_url && (
              <Button variant="outline" size="sm" onClick={() => setShowPdf(v => !v)} className="text-xs">
                {showPdf ? 'PDF\'i Gizle' : 'PDF\'i Göster'}
              </Button>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className={showPdf ? "flex gap-4 overflow-hidden" : "space-y-5"}>
          {showPdf && (
            <div className="flex-1 min-w-0 h-[75vh]">
              <iframe
                src={record.file_url}
                className="w-full h-full rounded-lg border border-border"
                title="Poliçe PDF"
              />
            </div>
          )}
          <div className={showPdf ? "w-80 shrink-0 overflow-y-auto space-y-5 pr-1" : "space-y-5"}>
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

              {/* Extracted data preview */}
              {record.extracted_data && Object.keys(record.extracted_data).length > 0 && (
                <div className="bg-white border border-amber-200 rounded-lg p-3 space-y-1.5">
                  <p className="text-xs font-semibold text-amber-900 mb-2">PDF'den Çıkarılan Veriler</p>
                  {(() => {
                    const labelMap = {
                      company_name: 'Şirket',
                      sirket: 'Şirket',
                      policy_type_name: 'Ana Tür',
                      police_zeyil_adi: 'Poliçe/Zeyil',
                      baslangic_tarihi: 'Başlangıç',
                      başlangıç_tarihi: 'Başlangıç',
                      bitis_tarihi: 'Bitiş',
                      adi_soyadi: 'Sigortalı',
                      adı_soyadı: 'Sigortalı',
                      sigortali_adi: 'Sigortalı',
                      sigortalı_adı: 'Sigortalı',
                      police_no: 'Poliçe No',
                      yenileme_no: 'Poliçe No',
                      zeyil_no: 'Poliçe No',
                      plaka: 'Plaka',
                      arac_plaka: 'Plaka',
                      araç_plaka: 'Plaka',
                      brüt_prim: 'Brüt Prim',
                      prim: 'Prim',
                      düzenleme_tarihi: 'Düzenleme Tarihi',
                      para_birimi: 'Para Birimi',
                      kur: 'Kur',
                    };
                    return Object.entries(record.extracted_data)
                      .filter(([, v]) => v != null && v !== '')
                      .map(([key, value]) => (
                        <div key={key} className="flex items-start gap-2 text-xs">
                          <span className="text-amber-700/70 shrink-0 w-28 truncate" title={key}>
                            {labelMap[key] || key}
                          </span>
                          <span className="font-medium text-amber-900 break-all">{String(value)}</span>
                        </div>
                      ));
                  })()}
                </div>
              )}

              <div className="space-y-3 pt-2">
                <div>
                  <label className="text-xs font-medium text-amber-900 mb-1.5 block">Şirket Seçin veya Ekleyin</label>
                  <Select value={selectedCompanyId} onValueChange={setSelectedCompanyId}>
                    <SelectTrigger className="bg-white border-amber-200">
                      <SelectValue placeholder="Şirket Seç..." />
                    </SelectTrigger>
                    <SelectContent>
                      {companies.map(c => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                      <SelectItem value="new" className="text-primary font-medium border-t border-border mt-1 pt-1">+ Yeni Şirket Ekle</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {selectedCompanyId === 'new' && (
                  <div>
                    <label className="text-xs font-medium text-amber-900 mb-1.5 block">Yeni Şirket Adı</label>
                    <Input 
                      placeholder="Örn: AK SİGORTA" 
                      value={newCompanyName} 
                      onChange={e => setNewCompanyName(e.target.value)} 
                      className="bg-white border-amber-200 uppercase"
                    />
                  </div>
                )}

                <div>
                  <label className="text-xs font-medium text-amber-900 mb-1.5 block">Ana Tür Adı</label>
                  <Input 
                    placeholder="Örn: Trafik Sigortası, Kasko Poliçesi..." 
                    value={newTypeName} 
                    onChange={e => setNewTypeName(e.target.value)} 
                    className="bg-white border-amber-200"
                  />
                </div>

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
          <div className="grid grid-cols-2 gap-3 p-4 bg-muted/40 rounded-xl">
            <div className="col-span-2 flex justify-end mb-[-10px]">
              <Button variant="ghost" size="sm" onClick={() => setShowNewTypeForm(true)} className="h-6 text-xs text-primary -mt-2 -mr-2">
                + Yeni Ana Tür Olarak Tanımla
              </Button>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Şube</p>
              <p className="font-medium mt-0.5">{record.branch_name || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Şirket</p>
              <p className="font-medium mt-0.5">{record.company_name || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Ana Tür</p>
              <Select
                value={record.policy_type_id || ''}
                disabled={isUpdatingType}
                onValueChange={async (newTypeId) => {
                  setIsUpdatingType(true);
                  try {
                    const selectedType = policyTypes.find(p => p.id === newTypeId);
                    await base44.entities.PolicyRecord.update(record.id, {
                      policy_type_id: selectedType.id,
                      policy_type_name: selectedType.name
                    });
                    setRecord({ ...record, policy_type_id: selectedType.id, policy_type_name: selectedType.name });
                    toast.success('Poliçe türü güncellendi. Listeye yansıması için tabloyu yenileyin.');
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
                   {Array.isArray(policyTypes) && policyTypes
                     .filter(pt => !record.company_id || pt.company_id === record.company_id)
                     .map(pt => (
                       <SelectItem key={pt.id} value={pt.id}>{pt.name}</SelectItem>
                   ))}
                 </SelectContent>
              </Select>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Durum</p>
              <p className="font-medium mt-0.5 capitalize">{record.extraction_status}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-muted-foreground mb-1">Poliçe/Zeyil</p>
              {editingZeyil ? (
                <div className="flex items-center gap-2">
                  <Select value={zeyilValue} onValueChange={setZeyilValue}>
                    <SelectTrigger className="h-7 text-xs flex-1 bg-secondary border-transparent">
                      <SelectValue placeholder="Seçin veya yazın" />
                    </SelectTrigger>
                    <SelectContent>
                      {ZEYIL_OPTIONS.map(opt => (
                        <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-7 text-xs flex-1"
                    placeholder="Veya elle yazın..."
                    value={zeyilValue}
                    onChange={e => setZeyilValue(e.target.value)}
                  />
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-green-600" onClick={handleSaveZeyil} disabled={savingZeyil}>
                    <Check className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" onClick={() => { setEditingZeyil(false); setZeyilValue(record.extracted_data?.police_zeyil_adi || ''); }}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{record.extracted_data?.police_zeyil_adi || <span className="text-muted-foreground/40">—</span>}</span>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditingZeyil(true)}>
                    <Pencil className="w-3 h-3" />
                  </Button>
                </div>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Dosya</p>
              <p className="font-medium mt-0.5 text-sm truncate">{record.file_name || '-'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Yükleme Tarihi</p>
              <p className="font-medium mt-0.5">{record.created_date ? new Date(record.created_date).toLocaleDateString('tr-TR') : '-'}</p>
            </div>
          </div>

          {/* Error */}
          {record.extraction_error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <strong>Hata:</strong> {record.extraction_error}
            </div>
          )}

          {/* Extracted Data */}
          {fieldsToDisplay.length > 0 && (
            <div>
              <h3 className="font-semibold mb-3 text-sm text-muted-foreground uppercase tracking-wide">Çıkarılması Gereken Veriler</h3>
              <div className="grid grid-cols-1 gap-2">
                {fieldsToDisplay.map(({ key, label }) => {
                  const value = record.extracted_data?.[key];
                  return (
                    <div key={key} className="p-2.5 border border-border rounded-lg group bg-white hover:border-primary/40 transition-colors">
                      <p className="text-[11px] font-medium text-muted-foreground mb-1">{label}</p>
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
                          <p className={`font-semibold text-sm break-words ${value == null || value === '' ? 'text-muted-foreground/40 italic' : 'text-foreground'}`}>
                            {value != null && value !== '' ? formatValue(key, value) : 'Veri Yok'}
                          </p>
                          <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => {
                            setFieldValues(prev => ({...prev, [key]: value}));
                            setEditingField(key);
                          }}>
                            <Pencil className="w-3 h-3 text-muted-foreground" />
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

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
  );
}