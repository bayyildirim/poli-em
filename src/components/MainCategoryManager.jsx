import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { X, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

export default function MainCategoryManager({ mainCategories, allPolicyTypes, onCategoriesChange }) {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [draggingType, setDraggingType] = useState(null);
  const [typeSearch, setTypeSearch] = useState('');

  const handleAddCategory = () => {
    if (newCategoryName.trim() && !mainCategories[newCategoryName]) {
      onCategoriesChange({ ...mainCategories, [newCategoryName]: [] });
      setNewCategoryName('');
    }
  };

  const handleDeleteCategory = (categoryName) => {
    if (!window.confirm(`"${categoryName}" ana türünü silmek istediğinize emin misiniz?`)) return;
    const updated = { ...mainCategories };
    delete updated[categoryName];
    onCategoriesChange(updated);
  };

  const handleDropOnCategory = (categoryName) => {
    if (draggingType && !(mainCategories[categoryName] || []).some(t => t.toLowerCase() === draggingType.toLowerCase())) {
      onCategoriesChange({ ...mainCategories, [categoryName]: [...(mainCategories[categoryName] || []), draggingType] });
    }
    setDraggingType(null);
  };

  const handleRemoveTypeFromCategory = (categoryName, typeName) => {
    const updated = { ...mainCategories };
    updated[categoryName] = updated[categoryName].filter(t => t !== typeName);
    if (updated[categoryName].length === 0) delete updated[categoryName];
    onCategoriesChange(updated);
  };

  const usedTypes = new Set(Object.values(mainCategories || {}).flat().map(t => t.toLowerCase()));
  const allPolicyTypesArray = Array.isArray(allPolicyTypes) ? allPolicyTypes : [];
  const filteredPolicyTypes = allPolicyTypesArray
    .filter(pt => pt && pt.name && pt.id)
    .filter(pt => {
      const normalizedName = String(pt?.name || '').trim().toLocaleLowerCase('tr-TR');
      if (!normalizedName || normalizedName === 'diğer') return false;
      const search = typeSearch.trim().toLocaleLowerCase('tr-TR');
      if (!search) return true;
      return [pt.name, pt.company_name]
        .filter(Boolean)
        .some(value => value.toLocaleLowerCase('tr-TR').includes(search));
    });

  const handleDragOver = (e) => e.preventDefault();

  return (
    <div className="space-y-6">
      <div className="sticky top-0 z-10 space-y-4 bg-background pb-4">
        <div>
          <h3 className="font-semibold text-sm mb-3">ANA TÜRLER (Global)</h3>
          <p className="text-xs text-muted-foreground mb-3">Bütün şirketlerde kullanılacak ana türleri tanımlayın.</p>
          
          {Object.keys(mainCategories || {}).length > 0 && (
            <div className="mb-4 p-3 border border-border rounded-lg bg-muted/20">
              <p className="text-xs text-muted-foreground font-medium mb-2">Tanımlı Ana Türler:</p>
              <div className="flex flex-wrap gap-2">
                {Object.keys(mainCategories || {}).map(cat => (
                  <span key={cat} className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium border border-primary/20">
                    {cat}
                  </span>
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

        {Object.keys(mainCategories || {}).length > 0 && (
          <div className="space-y-2 max-h-[25vh] overflow-y-auto pr-1">
            <p className="text-xs font-semibold text-muted-foreground">POLİÇE TÜRLERİ ATAMALARI</p>
            {Object.entries(mainCategories || {}).map(([categoryName, types]) => (
              <div key={categoryName} className="border border-border rounded-lg bg-white overflow-hidden">
                <div className="flex items-center gap-2 p-3 bg-muted/50 border-b border-border">
                  <span className="font-semibold text-sm flex-1">{categoryName}</span>
                  <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">{types.length} tür</span>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-red-500" onClick={() => handleDeleteCategory(categoryName)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
                <div className="p-3 bg-blue-50 min-h-[50px]" onDragOver={handleDragOver} onDrop={() => handleDropOnCategory(categoryName)}>
                  <div className="flex flex-wrap gap-2">
                    {types.length === 0 ? (
                      <span className="text-muted-foreground text-xs italic">Poliçe türü eklemek için sürükleyin</span>
                    ) : types.map(typeName => (
                      <div key={typeName} className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs border border-blue-200">
                        <span>{typeName}</span>
                        <button className="hover:text-blue-900" onClick={() => handleRemoveTypeFromCategory(categoryName, typeName)}>
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-col gap-3 mb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-sm text-muted-foreground">POLİÇE TÜRLERİ (Ana türlere atayın)</h3>
            <p className="text-xs text-muted-foreground mt-1">{filteredPolicyTypes.length} tür gösteriliyor</p>
          </div>
          <Input
            value={typeSearch}
            onChange={(e) => setTypeSearch(e.target.value)}
            placeholder="Poliçe türü veya şirket ara..."
            className="h-8 w-full sm:w-72"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
          {filteredPolicyTypes.length === 0 ? (
            <div className="col-span-full rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Aramanıza uygun poliçe türü bulunamadı.
            </div>
          ) : filteredPolicyTypes.map((pt) => {
            const isUsed = usedTypes.has(pt.name.toLowerCase());
            return (
              <div 
                key={pt.id} 
                draggable={!isUsed} 
                onDragStart={() => setDraggingType(pt.name)}
                className={`p-3 rounded border text-xs text-left transition-all ${isUsed ? 'bg-muted/30 border-border opacity-50 cursor-not-allowed' : 'bg-white border-border hover:bg-blue-50 hover:border-blue-400 cursor-move'}`}
              >
                <p className="font-medium whitespace-normal break-words leading-5" title={pt.name}>{pt.name}</p>
                {pt.company_name && <p className="text-muted-foreground text-xs mt-1 whitespace-normal break-words leading-4" title={pt.company_name}>{pt.company_name}</p>}
                <p className={`text-xs mt-2 ${isUsed ? 'text-green-600' : 'text-muted-foreground'}`}>{isUsed ? 'Kullanılıyor' : 'Sürükle'}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}