import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Edit2, Trash2, Plus } from 'lucide-react';
import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export default function MainCategoryManager({ mainCategories, onCategoriesChange }) {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryAbbr, setNewCategoryAbbr] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');
  const [editingCategory, setEditingCategory] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [editingAbbr, setEditingAbbr] = useState('');
  const [editingDesc, setEditingDesc] = useState('');
  const [showEditDialog, setShowEditDialog] = useState(false);

  const handleAddCategory = () => {
    if (newCategoryName.trim() && !mainCategories[newCategoryName]) {
      const newCat = { name: newCategoryName.trim(), abbreviation: newCategoryAbbr.trim() || null, description: newCategoryDesc.trim() || null };
      onCategoriesChange({ ...mainCategories, [newCategoryName]: newCat });
      setNewCategoryName('');
      setNewCategoryAbbr('');
      setNewCategoryDesc('');
    }
  };

  const handleRenameCategory = () => {
    const newName = editingName.trim();
    if (!newName) return;

    if (newName === editingCategory && editingAbbr === (mainCategories[editingCategory]?.abbreviation || '') && editingDesc === (mainCategories[editingCategory]?.description || '')) {
      setShowEditDialog(false);
      setEditingCategory(null);
      return;
    }

    if (newName !== editingCategory && mainCategories[newName]) {
      alert("Bu isimde bir ana tür zaten var.");
      return;
    }

    const updated = { ...mainCategories };
    const newData = { name: newName, abbreviation: editingAbbr.trim() || null, description: editingDesc.trim() || null };
    updated[newName] = newData;
    if (newName !== editingCategory) delete updated[editingCategory];
    onCategoriesChange(updated);
    setShowEditDialog(false);
    setEditingCategory(null);
  };

  const handleDeleteCategory = (categoryName) => {
    if (!window.confirm(`"${categoryName}" ana türünü silmek istediğinize emin misiniz?`)) return;
    const updated = { ...mainCategories };
    delete updated[categoryName];
    onCategoriesChange(updated);
  };

  const categories = Object.keys(mainCategories || {});

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold mb-1">Ana Türler Yönetimi</h2>
        <p className="text-sm text-muted-foreground">Bütün şirketlerde kullanılacak ana kategorileri tanımlayın ve yönetin.</p>
      </div>

      {categories.length > 0 && (
        <div className="border border-border rounded-lg overflow-hidden bg-card">
          <div className="p-4 border-b border-border bg-muted/30">
            <p className="text-sm font-semibold">Tanımlı Ana Türler ({categories.length})</p>
          </div>
          <div className="divide-y divide-border">
            {categories.map(cat => {
              const catData = mainCategories[cat];
              const abbr = catData?.abbreviation || null;
              const desc = catData?.description || null;
              return (
              <div key={cat} className="flex items-center justify-between p-4 hover:bg-muted/20 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                    <span className="text-primary font-semibold text-sm">{abbr || cat.charAt(0).toUpperCase()}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">{cat}</span>
                    <div className="flex items-center gap-2">
                      {abbr && <span className="text-xs text-muted-foreground">({abbr})</span>}
                      {desc && <span className="text-xs text-muted-foreground italic">{desc}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => { 
                      setEditingCategory(cat); 
                      setEditingName(cat); 
                      setEditingAbbr(abbr || '');
                      setEditingDesc(desc || '');
                      setShowEditDialog(true); 
                    }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Edit2 className="w-4 h-4" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => handleDeleteCategory(cat)}
                    className="text-red-500 hover:text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                  </div>
                  </div>
                  );
                  })}
          </div>
        </div>
      )}

      <div className="p-4 border border-primary/20 rounded-lg bg-primary/5 space-y-3">
         <p className="text-sm font-semibold">Yeni Ana Tür Ekle</p>
         <div className="flex gap-2 flex-wrap">
           <Input 
             placeholder="Ana tür adı (örn: Trafik, Sağlık)..." 
             value={newCategoryName} 
             onChange={(e) => setNewCategoryName(e.target.value)} 
             className="text-sm flex-1 min-w-40"
             onKeyPress={(e) => { if (e.key === 'Enter') handleAddCategory(); }}
           />
           <Input 
             placeholder="Kısaltma (örn: T, S)..." 
             value={newCategoryAbbr} 
             onChange={(e) => setNewCategoryAbbr(e.target.value.toUpperCase())} 
             className="text-sm w-20"
             onKeyPress={(e) => { if (e.key === 'Enter') handleAddCategory(); }}
             maxLength="2"
           />
         </div>
         <div className="flex gap-2">
           <Input 
             placeholder="Açıklama (örn: Tamamlayıcı Sağlık, Ferdi Kaza)..." 
             value={newCategoryDesc} 
             onChange={(e) => setNewCategoryDesc(e.target.value)} 
             className="text-sm flex-1"
             onKeyPress={(e) => { if (e.key === 'Enter') handleAddCategory(); }}
           />
           <Button onClick={handleAddCategory} className="gap-1 shrink-0">
             <Plus className="w-4 h-4" /> Ekle
           </Button>
         </div>
       </div>

      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ana Türü Düzenle</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Ana Tür Adı</label>
              <Input 
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                placeholder="Ana tür adı girin"
                onKeyPress={(e) => { if (e.key === 'Enter') handleRenameCategory(); }}
                autoFocus
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Kısaltma</label>
              <Input 
                value={editingAbbr}
                onChange={(e) => setEditingAbbr(e.target.value.toUpperCase())}
                placeholder="T, K, S, vb. (1-2 harf)"
                onKeyPress={(e) => { if (e.key === 'Enter') handleRenameCategory(); }}
                maxLength="2"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Açıklama (İsteğe Bağlı)</label>
              <Input 
                value={editingDesc}
                onChange={(e) => setEditingDesc(e.target.value)}
                placeholder="Örn: Tamamlayıcı Sağlık, Ferdi Kaza"
                onKeyPress={(e) => { if (e.key === 'Enter') handleRenameCategory(); }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>İptal</Button>
            <Button onClick={handleRenameCategory}>Kaydet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}