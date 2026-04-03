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

  const saveMainCategories = async (newCategories) => {
    const user = await base44.auth.me();
    if (!user) return;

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
    <div className="p-6 max-w-[1200px] mx-auto space-y-6">
      <MainCategoriesHeader />
      <MainCategoriesStats count={Object.keys(mainCategories || {}).length} />
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="p-6">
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