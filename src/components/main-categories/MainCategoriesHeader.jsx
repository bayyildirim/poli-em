import { Settings2 } from 'lucide-react';

export default function MainCategoriesHeader() {
  return (
    <div>
      <div className="flex items-center gap-2">
        <Settings2 className="w-5 h-5 text-primary" />
        <h1 className="text-2xl font-bold">Ana Türler</h1>
      </div>
      <p className="text-sm text-muted-foreground mt-1">Şirketlerden bağımsız ana kategori yapısını burada yönetin.</p>
    </div>
  );
}