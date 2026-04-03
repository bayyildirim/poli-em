import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Edit2, Trash2, Plus, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export default function ZeyilTypeManager({ zeyilTypes = [], onTypesChange }) {
  const normalizedGroups = Array.isArray(zeyilTypes)
    ? zeyilTypes.reduce((acc, type) => ({ ...acc, [type]: [] }), {})
    : (zeyilTypes || {});

  const [newTypeName, setNewTypeName] = useState('');
  const [newAliasName, setNewAliasName] = useState('');
  const [expandedType, setExpandedType] = useState(null);
  const [editingTypeIndex, setEditingTypeIndex] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [showEditDialog, setShowEditDialog] = useState(false);

  const handleAddType = () => {
    const value = newTypeName.trim();
    if (value && !normalizedGroups[value]) {
      onTypesChange({ ...normalizedGroups, [value]: [] });
      setNewTypeName('');
    }
  };

  const handleAddAlias = (typeName) => {
    const value = newAliasName.trim();
    if (!value) return;
    const currentAliases = normalizedGroups[typeName] || [];
    if (currentAliases.includes(value)) return;
    onTypesChange({
      ...normalizedGroups,
      [typeName]: [...currentAliases, value]
    });
    setNewAliasName('');
  };

  const handleDeleteAlias = (typeName, aliasIndex) => {
    onTypesChange({
      ...normalizedGroups,
      [typeName]: (normalizedGroups[typeName] || []).filter((_, index) => index !== aliasIndex)
    });
  };

  const handleRenameType = () => {
    const keys = Object.keys(normalizedGroups);
    const oldName = keys[editingTypeIndex];
    const newName = editingName.trim();

    if (newName && editingTypeIndex !== null && oldName) {
      const updated = { ...normalizedGroups };
      const aliases = updated[oldName] || [];
      delete updated[oldName];
      updated[newName] = aliases;
      onTypesChange(updated);
      setShowEditDialog(false);
      setEditingTypeIndex(null);
    }
  };

  const handleDeleteType = (index) => {
    const keys = Object.keys(normalizedGroups);
    const typeName = keys[index];
    if (!window.confirm(`"${typeName}" türünü silmek istediğinize emin misiniz?`)) return;
    const updated = { ...normalizedGroups };
    delete updated[typeName];
    onTypesChange(updated);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold mb-1">Poliçe/Zeyil Türleri Yönetimi</h2>
        <p className="text-sm text-muted-foreground">Poliçe/Zeyil alanı için kullanılabilecek seçenekleri tanımlayın.</p>
      </div>

      {Object.keys(normalizedGroups).length > 0 && (
        <div className="border border-border rounded-lg overflow-hidden bg-card">
          <div className="p-4 border-b border-border bg-muted/30">
            <p className="text-sm font-semibold">TANIMLI TÜRLER ({Object.keys(normalizedGroups).length})</p>
          </div>
          <div className="divide-y divide-border">
            {Object.entries(normalizedGroups).map(([type, aliases], idx) => {
              const isOpen = expandedType === type;
              return (
                <div key={type} className="transition-colors">
                  <div className="flex items-center justify-between p-4 hover:bg-muted/20">
                    <button
                      type="button"
                      onClick={() => setExpandedType(isOpen ? null : type)}
                      className="flex items-center gap-3 flex-1 text-left"
                    >
                      <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                        <span className="text-primary font-semibold text-sm">{type.charAt(0).toUpperCase()}</span>
                      </div>
                      <div>
                        <div className="font-medium uppercase">{type}</div>
                        <div className="text-xs text-muted-foreground uppercase">ANA ZEYİL TÜRÜ • EŞLEŞEN ALT TÜR: {aliases.length}</div>
                      </div>
                      {isOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-auto" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-auto" />}
                    </button>
                    <div className="flex gap-2 ml-3">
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
                  {isOpen && (
                    <div className="px-4 pb-4 pt-0 bg-muted/10">
                      <div className="space-y-2 pl-11">
                        {(aliases || []).length > 0 ? (
                          (aliases || []).map((alias, aliasIndex) => (
                            <div key={`${type}-${alias}-${aliasIndex}`} className="flex items-center justify-between rounded-md border border-border bg-background px-3 py-2 text-sm">
                              <span>{alias}</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteAlias(type, aliasIndex)}
                                className="h-7 px-2 text-red-500 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground">Henüz alt tür eklenmedi.</p>
                        )}
                        <div className="flex gap-2 pt-2">
                          <Input
                            placeholder="Sistemin bulduğu zeyil adı"
                            value={newAliasName}
                            onChange={(e) => setNewAliasName(e.target.value)}
                            className="text-sm"
                            onKeyPress={(e) => { if (e.key === 'Enter') handleAddAlias(type); }}
                          />
                          <Button onClick={() => handleAddAlias(type)} className="gap-1 shrink-0">
                            <Plus className="w-4 h-4" /> Ekle
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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