import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Tags } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import ZeyilTypeManager from '@/components/ZeyilTypeManager';
import DetectedTypesPanel from '@/components/companies/DetectedTypesPanel';
import { toast } from 'sonner';

const normalizeValue = (value = '') => String(value).trim().toLocaleLowerCase('tr-TR');

const DEFAULT_TYPES = {
  'Poliçe': [],
  'İptal': [],
  'Plaka Değişikliği': [],
  'Adres Değişikliği': [],
  'Bedel Değişikliği': [],
  'Vade Değişikliği': [],
  'Tecdit': [],
  'Sigortalı Değişikliği': []
};

export default function ZeyilDefinitions() {
  const [zeyilTypes, setZeyilTypes] = useState(DEFAULT_TYPES);
  const [policyRecords, setPolicyRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      const [records, settings] = await Promise.all([
        base44.entities.PolicyRecord.list('', 10000),
        loadSettings()
      ]);
      setPolicyRecords(records);
      setZeyilTypes(settings);
      setLoading(false);
    };

    loadData();
  }, []);

  const loadSettings = async () => {
    const user = await base44.auth.me();
    if (!user) return DEFAULT_TYPES;
    const settings = await base44.entities.UserSettings.filter({ user_email: user.email });

    for (const setting of settings) {
      if (setting.page === 'policies' || setting.page === 'companies') {
        if (setting.zeyil_type_groups) {
          try {
            return JSON.parse(setting.zeyil_type_groups);
          } catch {
            return DEFAULT_TYPES;
          }
        }
        if (setting.zeyil_types) {
          try {
            const parsed = JSON.parse(setting.zeyil_types);
            return Array.isArray(parsed)
              ? parsed.reduce((acc, type) => ({ ...acc, [type]: [] }), {})
              : parsed;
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

  const assignDetectedType = async (detectedValue, targetType) => {
    const normalizedDetectedValue = normalizeValue(detectedValue);
    const updatedTypes = { ...zeyilTypes };

    Object.keys(updatedTypes).forEach((mainType) => {
      updatedTypes[mainType] = (updatedTypes[mainType] || []).filter(
        (alias) => normalizeValue(alias) !== normalizedDetectedValue
      );
    });

    const currentAliases = updatedTypes[targetType] || [];
    if (!currentAliases.some((alias) => normalizeValue(alias) === normalizedDetectedValue)) {
      updatedTypes[targetType] = [...currentAliases, detectedValue];
    }

    await saveZeyilTypes(updatedTypes);
  };

  const deleteDetectedTypeEverywhere = async (detectedValue) => {
    const normalizedDetectedValue = normalizeValue(detectedValue);
    const matchingRecords = policyRecords.filter(
      (record) => normalizeValue(record.zeyil_type) === normalizedDetectedValue
    );

    for (const record of matchingRecords) {
      await base44.entities.PolicyRecord.update(record.id, {
        extracted_data: {
          ...(record.extracted_data || {}),
          police_zeyil_adi: 'Poliçe'
        },
        document_type: 'Poliçe',
        zeyil_type: null
      });
    }

    setPolicyRecords((prev) => prev.map((record) => (
      normalizeValue(record.zeyil_type) === normalizedDetectedValue
        ? {
            ...record,
            extracted_data: {
              ...(record.extracted_data || {}),
              police_zeyil_adi: 'Poliçe'
            },
            document_type: 'Poliçe',
            zeyil_type: null
          }
        : record
    )));

    toast.success('Seçilen zeyil türü tüm kayıtlardan silindi');
  };

  const definedZeyilTypes = new Set(
    Object.entries(zeyilTypes || {}).flatMap(([mainType, aliases = []]) => [mainType, ...(aliases || [])])
      .map(value => String(value).trim().toLocaleLowerCase('tr-TR'))
      .filter(Boolean)
  );

  const detectedTypes = Array.from(
    policyRecords.reduce((acc, record) => {
      const rawValue = String(record.zeyil_type || '').trim();
      const normalizedValue = rawValue.toLocaleLowerCase('tr-TR');
      if (!rawValue || definedZeyilTypes.has(normalizedValue)) return acc;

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
  ).sort((a, b) => a.value.localeCompare(b.value, 'tr'));

  if (loading) {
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
            <CardTitle className="flex items-center gap-2 text-base md:text-xl">
              <Tags className="w-4 h-4 md:w-5 md:h-5" />
              Poliçe/Zeyil Tanımları
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 md:p-6 pt-0 md:pt-0">
            <ZeyilTypeManager zeyilTypes={zeyilTypes} onTypesChange={saveZeyilTypes} />
          </CardContent>
        </Card>

        <div className="min-w-0">
          <DetectedTypesPanel
            types={detectedTypes}
            mainTypes={Object.keys(zeyilTypes || {})}
            onAssignType={assignDetectedType}
            onDeleteType={deleteDetectedTypeEverywhere}
          />
        </div>
      </div>
    </div>
  );
}