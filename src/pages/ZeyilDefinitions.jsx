import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { Tags, Wand2, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import ZeyilTypeManager from '@/components/ZeyilTypeManager';
import DetectedTypesPanel from '@/components/companies/DetectedTypesPanel';
import { toast } from 'sonner';

const normalizeValue = (value = '') => String(value).trim().toLocaleLowerCase('tr-TR');

const DEFAULT_TYPES = {
  plus: {
    label: 'Artı Primli',
    canonical_names: {}
  },
  minus: {
    label: 'Eksi Primli',
    canonical_names: {}
  },
  zero: {
    label: 'Pirimsiz',
    canonical_names: {}
  }
};

export default function ZeyilDefinitions() {
  const [zeyilTypes, setZeyilTypes] = useState(DEFAULT_TYPES);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [isAddingFromPdfs, setIsAddingFromPdfs] = useState(false);

  // Poliçe kayıtları uygulama genelinde paylaşılan cache'ten gelir — sayfa anında açılır
  const { data: policyRecords = [] } = useQuery({
    queryKey: ['policyRecords'],
    queryFn: () => loadAllPolicyRecords(),
  });

  useEffect(() => {
    loadSettings().then((settings) => {
      setZeyilTypes(settings);
      setLoadingSettings(false);
    });
  }, []);

  const loadSettings = async () => {
    const user = await base44.auth.me();
    if (!user) return DEFAULT_TYPES;
    const settings = await base44.entities.UserSettings.filter({ user_email: user.email });

    for (const setting of settings) {
      if (setting.page === 'policies' || setting.page === 'companies') {
        if (setting.zeyil_type_groups) {
          try {
            const parsed = JSON.parse(setting.zeyil_type_groups);
            // Eski yapıdan yeni yapıya dönüşüm
            if (!parsed.plus || !parsed.minus || !parsed.zero) {
              const converted = {
                plus: { label: 'Artı Primli', canonical_names: {} },
                minus: { label: 'Eksi Primli', canonical_names: {} },
                zero: { label: 'Pirimsiz', canonical_names: {} }
              };
              Object.entries(parsed).forEach(([key, aliases]) => {
                if (['plus', 'minus', 'zero'].includes(key)) {
                  converted[key] = { label: DEFAULT_TYPES[key].label, canonical_names: aliases.reduce((acc, a) => ({ ...acc, [a]: [] }), {}) };
                } else {
                  // Eski canonical isimleri plus'a taşı
                  converted.plus.canonical_names[key] = Array.isArray(aliases) ? aliases : [];
                }
              });
              return converted;
            }
            return parsed;
          } catch {
            return DEFAULT_TYPES;
          }
        }
      }
    }

    return DEFAULT_TYPES;
  };

  const saveZeyilTypes = async (newTypes) => {
    const user = await base44.auth.me();
    if (!user) return;

    const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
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
  };

  const handleAutoAddFromPdfs = async () => {
    setIsAddingFromPdfs(true);
    try {
      const res = await base44.functions.invoke('autoAddZeyilTypesFromPdfs', {});
      if (res.data?.success) {
        const { stats, totalAdded } = res.data;
        
        // Yeni tipleri yükle
        const newSettings = await loadSettings();
        setZeyilTypes(newSettings);
        
        toast.success(res.data.message || `PDF'lerden ${totalAdded} yeni zeyil türü eklendi`, {
          description: `Artı Primli: ${stats.plus.count}, Eksi Primli: ${stats.minus.count}, Pirimsiz: ${stats.zero.count}`
        });
      } else {
        toast.error(res.data?.error || 'Zeyil türleri eklenirken bir hata oluştu');
      }
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setIsAddingFromPdfs(false);
    }
  };

  const assignDetectedType = async (detectedValue, targetCategory, targetCanonical) => {
    const normalizedDetectedValue = normalizeValue(detectedValue);
    const updatedTypes = { ...zeyilTypes };

    // Önce tüm kategorilerden sil
    Object.keys(updatedTypes).forEach((category) => {
      Object.keys(updatedTypes[category].canonical_names || {}).forEach((canonical) => {
        updatedTypes[category].canonical_names[canonical] = (updatedTypes[category].canonical_names[canonical] || []).filter(
          (alias) => normalizeValue(alias) !== normalizedDetectedValue
        );
      });
    });

    // Hedef canonical'a ekle
    if (updatedTypes[targetCategory]?.canonical_names?.[targetCanonical]) {
      const currentAliases = updatedTypes[targetCategory].canonical_names[targetCanonical] || [];
      if (!currentAliases.some((alias) => normalizeValue(alias) === normalizedDetectedValue)) {
        updatedTypes[targetCategory].canonical_names[targetCanonical] = [...currentAliases, detectedValue];
      }
    }

    await saveZeyilTypes(updatedTypes);
  };

  const addCanonicalName = async (category, canonicalName) => {
    const updatedTypes = { ...zeyilTypes };
    if (!updatedTypes[category]) return;
    if (!updatedTypes[category].canonical_names) {
      updatedTypes[category].canonical_names = {};
    }
    if (!updatedTypes[category].canonical_names[canonicalName]) {
      updatedTypes[category].canonical_names[canonicalName] = [];
      await saveZeyilTypes(updatedTypes);
    }
  };

  const deleteCanonicalName = async (category, canonicalName) => {
    const updatedTypes = { ...zeyilTypes };
    if (updatedTypes[category]?.canonical_names?.[canonicalName]) {
      delete updatedTypes[category].canonical_names[canonicalName];
      await saveZeyilTypes(updatedTypes);
    }
  };

  const addAlias = async (category, canonicalName, alias) => {
    const updatedTypes = { ...zeyilTypes };
    if (!updatedTypes[category]?.canonical_names?.[canonicalName]) return;
    const currentAliases = updatedTypes[category].canonical_names[canonicalName] || [];
    const normalizedAlias = normalizeValue(alias);
    if (!currentAliases.some((a) => normalizeValue(a) === normalizedAlias)) {
      updatedTypes[category].canonical_names[canonicalName] = [...currentAliases, alias];
      await saveZeyilTypes(updatedTypes);
    }
  };

  const deleteAlias = async (category, canonicalName, aliasIndex) => {
    const updatedTypes = { ...zeyilTypes };
    if (!updatedTypes[category]?.canonical_names?.[canonicalName]) return;
    updatedTypes[category].canonical_names[canonicalName].splice(aliasIndex, 1);
    await saveZeyilTypes(updatedTypes);
  };

  const definedZeyilTypes = useMemo(() => new Set(
    Object.entries(zeyilTypes || {}).flatMap(([category, data]) => {
      const canonicals = Object.keys(data.canonical_names || {});
      const aliases = Object.values(data.canonical_names || {}).flat();
      return [...canonicals, ...aliases];
    })
      .map(value => String(value).trim().toLocaleLowerCase('tr-TR'))
      .filter(Boolean)
  ), [zeyilTypes]);

  const detectedTypes = useMemo(() => Array.from(
    policyRecords.reduce((acc, record) => {
      const rawValue = String(record.extracted_data?.police_zeyil_adi || '').trim();
      if (!rawValue || definedZeyilTypes.has(normalizeValue(rawValue))) return acc;

      const normalizedValue = normalizeValue(rawValue);
      const existing = acc.get(normalizedValue) || {
        id: normalizedValue,
        value: rawValue,
        count: 0,
        examples: [],
        files: []
      };

      existing.count += 1;
      const example = record.file_name || record.company_name || '';
      if (example && existing.examples.length < 2 && !existing.examples.includes(example)) {
        existing.examples.push(example);
      }
      if (record.file_url && existing.files.length < 2 && !existing.files.some((file) => file.url === record.file_url)) {
        existing.files.push({
          name: record.file_name || 'Poliçe dosyası',
          url: record.file_url
        });
      }
      acc.set(normalizedValue, existing);
      return acc;
    }, new Map()).values()
  ).sort((a, b) => a.value.localeCompare(b.value, 'tr')), [policyRecords, definedZeyilTypes]);

  if (loadingSettings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-3 md:p-6 max-w-[1600px] mx-auto">
      <div className="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader className="p-4 md:p-6">
            <CardTitle className="flex items-center justify-between gap-2 text-base md:text-xl">
              <div className="flex items-center gap-2">
                <Tags className="w-4 h-4 md:w-5 md:h-5" />
                Zeyil Tanımları
              </div>
              <Button 
                size="sm" 
                variant="outline" 
                className="h-8 text-xs gap-1.5 border-purple-300 text-purple-700 hover:bg-purple-50"
                onClick={handleAutoAddFromPdfs}
                disabled={isAddingFromPdfs}
              >
                {isAddingFromPdfs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAddingFromPdfs ? 'Tarayor...' : 'PDF\'lerden Otomatik Ekle'}
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 md:p-6 pt-0 md:pt-0">
            <ZeyilTypeManager 
              zeyilTypes={zeyilTypes} 
              onTypesChange={saveZeyilTypes}
              onAddCanonical={addCanonicalName}
              onDeleteCanonical={deleteCanonicalName}
              onAddAlias={addAlias}
              onDeleteAlias={deleteAlias}
            />
          </CardContent>
        </Card>

        <div className="min-w-0">
          <DetectedTypesPanel
            types={detectedTypes}
            mainTypes={Object.keys(zeyilTypes || {})}
            categories={Object.entries(zeyilTypes || {}).map(([key, data]) => ({
              key,
              label: data.label,
              canonicals: Object.keys(data.canonical_names || {})
            }))}
            onAssignType={assignDetectedType}
            onDeleteType={async (detectedValue) => {
              // Silme işlemini DetectedTypesPanel içinde handle et
              toast.info('Silme işlemi henüz implement edilmedi');
            }}
          />
        </div>
      </div>
    </div>
  );
}