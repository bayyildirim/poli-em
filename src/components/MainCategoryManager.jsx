import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { X, Trash2 } from 'lucide-react';
import { useState } from 'react';

export default function MainCategoryManager({ mainCategories, onCategoriesChange }) {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState(null);
  const [editingName, setEditingName] = useState('');

  const handleAddCategory = () => {
    if (newCategoryName.trim() && !mainCategories[newCategoryName]) {
      onCategoriesChange({ ...mainCategories, [newCategoryName]: [] });
      setNewCategoryName('');
    }
  };

  const handleRenameCategory = (oldName, newName) => {
    if (newName.trim() && newName !== oldName && !mainCategories[newName]) {
      const updated = { ...mainCategories };
      updated[newName] = updated[oldName];
      delete updated[oldName];
      onCategoriesChange(updated);
      setEditingCategory(null);
    }
  };

  const handleDeleteCategory = (categoryName) => {
    if (!window.confirm(`"${categoryName}" ana türünü silmek istediğinize emin misiniz?`)) return;
    const updated = { ...mainCategories };
    delete updated[categoryName];
    onCategoriesChange(updated);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-sm mb-3">ANA TÜRLER (Global)</h3>
        <p className="text-xs text-muted-foreground mb-4">Bütün şirketlerde kullanılacak ana türleri tanımlayın.</p>
        
        {Object.keys(mainCategories || {}).length > 0 && (
          <div className="mb-4 p-3 border border-border rounded-lg bg-muted/20">
            <p className="text-xs text-muted-foreground font-medium mb-2">Tanımlı Ana Türler:</p>
            <div className="flex flex-wrap gap-2">
              {Object.keys(mainCategories || {}).map(cat => (
                <div key={cat} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary rounded-full text-sm font-medium border border-primary/20">
                  {editingCategory === cat ? (
                    <div className="flex gap-1">
                      <Input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="h-6 text-xs px-2"
                        autoFocus
                        onKeyPress={(e) => { if (e.key === 'Enter') handleRenameCategory(cat, editingName); }}
                      />
                      <Button size="sm" className="h-6 px-2 text-xs" onClick={() => handleRenameCategory(cat, editingName)}>✓</Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span>{cat}</span>
                      <button onClick={() => { setEditingCategory(cat); setEditingName(cat); }} className="hover:opacity-70">
                        ✎
                      </button>
                      <button onClick={() => handleDeleteCategory(cat)} className="hover:text-red-600">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="p-4 border border-border rounded-lg bg-muted/20">
        <p className="text-sm font-medium mb-2">Yeni Ana Tür Ekle</p>
        <div className="flex gap-2">
          <Input 
            placeholder="Ana tür adı (örn: Araç Sigortaları, Sağlık Sigortaları)..." 
            value={newCategoryName} 
            onChange={(e) => setNewCategoryName(e.target.value)} 
            className="text-sm h-8"
            onKeyPress={(e) => { if (e.key === 'Enter') handleAddCategory(); }}
          />
          <Button size="sm" onClick={handleAddCategory} className="h-8">Ekle</Button>
        </div>
      </div>
    </div>
  );
}