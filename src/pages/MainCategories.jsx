import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import MainCategoryManager from '@/components/MainCategoryManager';
import MainCategoriesHeader from '@/components/main-categories/MainCategoriesHeader';
import MainCategoriesStats from '@/components/main-categories/MainCategoriesStats';
import { toast } from 'sonner';

export default function MainCategories() {
  const [policyTypes, setPolicyTypes] = useState([]);
  const [mainCategories, setMainCategories] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      const [types, settings] = await Promise.all([
        base44.entities.PolicyType.list(),
        loadSettings()
      ]);
      setPolicyTypes(types);
      setMainCategories(settings);
      setLoading(false);
    };

    loadData();
  }, []);

  const loadSettings = async () => {
    const user = await base44.auth.me();
    if (!user) return {};
    const settings = await base44.entities.UserSettings.filter({ user_email: user.email });

    for (const setting of settings) {
      if ((setting.page === 'policies' || setting.page === 'companies') && setting.type_groups) {
        try {
          return JSON.parse(setting.type_groups);
        } catch {
          return {};
        }
      }
    }

    return {};
  };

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

  const syncPolicyTypes = async (oldCategories, newCategories) => {
    const oldNames = new Set(Object.keys(oldCategories || {}));
    const newNames = new Set(Object.keys(newCategories || {}));
    const currentTypes = await base44.entities.PolicyType.list();

    // Added categories → create PolicyType if not exists
    for (const name of newNames) {
      if (!currentTypes.find(pt => pt.name === name)) {
        await base44.entities.PolicyType.create({
          name,
          extraction_fields: STANDARD_EXTRACTION_FIELDS
        });
      }
    }

    // Removed categories → delete PolicyType
    for (const name of oldNames) {
      if (!newNames.has(name)) {
        const matching = currentTypes.find(pt => pt.name === name);
        if (matching) {
          await base44.entities.PolicyType.delete(matching.id);
        }
      }
    }

    // Renamed categories → update PolicyType name
    // Detect rename: old name removed + new name added at same position
    // Simple approach: if a name changed, it was already handled above (delete old + create new)

    // Refresh policyTypes state
    const refreshed = await base44.entities.PolicyType.list();
    setPolicyTypes(refreshed);
  };

  const saveMainCategories = async (newCategories) => {
    const user = await base44.auth.me();
    if (!user) return;

    // Sync PolicyType records
    await syncPolicyTypes(mainCategories, newCategories);

    const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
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
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-3 md:p-6 max-w-[1200px] mx-auto space-y-4 md:space-y-6">
      <MainCategoriesHeader />
      <MainCategoriesStats count={Object.keys(mainCategories || {}).length} />
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="p-3 md:p-6">
          <MainCategoryManager
            mainCategories={mainCategories}
            allPolicyTypes={policyTypes}
            onCategoriesChange={saveMainCategories}
          />
        </CardContent>
      </Card>
    </div>
  );
}