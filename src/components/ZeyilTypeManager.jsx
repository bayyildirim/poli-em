import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Edit2, Trash2, Plus } from 'lucide-react';
import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export default function ZeyilTypeManager({ zeyilTypes = [], onTypesChange }) {
  const [newTypeName, setNewTypeName] = useState('');
  const [editingTypeIndex, setEditingTypeIndex] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [showEditDialog, setShowEditDialog] = useState(false);

  const handleAddType = () => {
    if (newTypeName.trim() && !zeyilTypes.includes(newTypeName.trim())) {
      onTypesChange([...zeyilTypes, newTypeName.trim()]);
      setNewTypeName('');
    }
  };

  const handleRenameType = () => {
    if (editingName.trim() && editingTypeIndex !== null) {
      const updated = [...zeyilTypes];
      updated[editingTypeIndex] = editingName.trim();
      onTypesChange(updated);
      setShowEditDialog(false);
      setEditingTypeIndex(null);
    }
  };

  const handleDeleteType = (index) => {
    if (!window.confirm(`"${zeyilTypes[index]}" türünü silmek istediğinize emin misiniz?`)) return;
    const updated = [...zeyilTypes];
    updated.splice(index, 1);
    onTypesChange(updated);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold mb-1">Poliçe/Zeyil Türleri Yönetimi</h2>
        <p className="text-sm text-muted-foreground">Poliçe/Zeyil alanı için kullanılabilecek seçenekleri tanımlayın.</p>
      </div>

      {zeyilTypes.length > 0 && (
        <div className="border border-border rounded-lg overflow-hidden bg-card">
          <div className="p-4 border-b border-border bg-muted/30">
            <p className="text-sm font-semibold">Tanımlı Türler ({zeyilTypes.length})</p>
          </div>
          <div className="divide-y divide-border">
            {zeyilTypes.map((type, idx) => (
              <div key={idx} className="flex items-center justify-between p-4 hover:bg-muted/20 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                    <span className="text-primary font-semibold text-sm">{type.charAt(0).toUpperCase()}</span>
                  </div>
                  <span className="font-medium">{type}</span>
                </div>
                <div className="flex gap-2">
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => { setEditingTypeIndex(idx); setEditingName(type); setShowEditDialog(true); }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Edit2 className="w-4 h-4" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => handleDeleteType(idx)}
                    className="text-red-500 hover:text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-4 border border-primary/20 rounded-lg bg-primary/5">
        <p className="text-sm font-semibold mb-3">Yeni Tür Ekle</p>
        <div className="flex gap-2">
          <Input 
            placeholder="Örn: Poliçe, İptal, Plaka Değişikliği..." 
            value={newTypeName} 
            onChange={(e) => setNewTypeName(e.target.value)} 
            className="text-sm"
            onKeyPress={(e) => { if (e.key === 'Enter') handleAddType(); }}
          />
          <Button onClick={handleAddType} className="gap-1 shrink-0">
            <Plus className="w-4 h-4" /> Ekle
          </Button>
        </div>
      </div>

      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Türü Düzenle</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Tür Adı</label>
              <Input 
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                placeholder="Tür adı girin"
                onKeyPress={(e) => { if (e.key === 'Enter') handleRenameType(); }}
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>İptal</Button>
            <Button onClick={handleRenameType}>Kaydet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}