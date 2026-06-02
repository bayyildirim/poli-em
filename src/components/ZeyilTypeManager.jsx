import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Plus, Trash2, Edit2, ChevronDown, ChevronRight, Tag, FolderPlus } from 'lucide-react';
import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const CATEGORIES = {
  plus: { label: 'Artı Primli', color: 'bg-green-50 text-green-700 border-green-200' },
  minus: { label: 'Eksi Primli', color: 'bg-red-50 text-red-700 border-red-200' },
  zero: { label: 'Pirimsiz', color: 'bg-slate-50 text-slate-700 border-slate-200' }
};

export default function ZeyilTypeManager({ 
  zeyilTypes = {}, 
  onTypesChange,
  onAddCanonical,
  onDeleteCanonical,
  onAddAlias,
  onDeleteAlias
}) {
  const [expandedCategory, setExpandedCategory] = useState('plus');
  const [newCanonicalName, setNewCanonicalName] = useState('');
  const [newAliasName, setNewAliasName] = useState('');
  const [addingCanonicalFor, setAddingCanonicalFor] = useState(null);
  const [addingAliasFor, setAddingAliasFor] = useState(null);
  const [editingCanonical, setEditingCanonical] = useState(null);
  const [editedName, setEditedName] = useState('');

  const handleAddCanonical = async () => {
    const value = newCanonicalName.trim();
    if (!value || !addingCanonicalFor) return;
    await onAddCanonical?.(addingCanonicalFor, value);
    setNewCanonicalName('');
    setAddingCanonicalFor(null);
  };

  const handleAddAlias = async (canonicalName) => {
    const value = newAliasName.trim();
    if (!value || !addingAliasFor) return;
    await onAddAlias?.(addingAliasFor.category, canonicalName, value);
    setNewAliasName('');
    setAddingAliasFor(null);
  };

  const handleDeleteCanonical = async (category, canonicalName) => {
    if (window.confirm(`"${canonicalName}" silinecek. Emin misiniz?`)) {
      await onDeleteCanonical?.(category, canonicalName);
    }
  };

  const handleDeleteAlias = async (category, canonicalName, aliasIndex) => {
    await onDeleteAlias?.(category, canonicalName, aliasIndex);
  };

  const handleRenameCanonical = async (category, oldName) => {
    const newName = editedName.trim();
    if (newName && newName !== oldName) {
      // Önce aliases'leri al
      const aliases = zeyilTypes[category]?.canonical_names?.[oldName] || [];
      // Eski canonical'ı sil
      await onDeleteCanonical?.(category, oldName);
      // Yeni canonical'a aliases'leri ekle
      await onAddCanonical?.(category, newName);
      for (const alias of aliases) {
        await onAddAlias?.(category, newName, alias);
      }
      setEditingCanonical(null);
      setEditedName('');
    }
  };

  return (
    <div className="space-y-4">
      {Object.entries(CATEGORIES).map(([categoryKey, categoryInfo]) => {
        const categoryData = zeyilTypes[categoryKey] || { canonical_names: {} };
        const canonicalNames = Object.keys(categoryData.canonical_names || {});
        const isExpanded = expandedCategory === categoryKey;

        return (
          <Card key={categoryKey} className={`border-2 ${isExpanded ? categoryInfo.color : 'border-slate-200'}`}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => setExpandedCategory(isExpanded ? null : categoryKey)}
                  className="flex items-center gap-2 font-semibold"
                >
                  {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  <span className={isExpanded ? '' : 'text-slate-600'}>{categoryInfo.label}</span>
                  <Badge variant="secondary" className={categoryInfo.color}>
                    {canonicalNames.length}
                  </Badge>
                </button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddingCanonicalFor(categoryKey);
                  }}
                >
                  <Plus className="w-3 h-3 mr-1" />
                  Yeni
                </Button>
              </div>

              {isExpanded && (
                <div className="space-y-3 mt-4">
                  {canonicalNames.length === 0 && (
                    <p className="text-sm text-slate-500 italic">Henüz zeyil türü eklenmemiş.</p>
                  )}

                  {canonicalNames.map((canonicalName) => {
                    const aliases = categoryData.canonical_names[canonicalName] || [];
                    const isEditing = editingCanonical === canonicalName;

                    return (
                      <div key={canonicalName} className="border rounded-lg p-3 bg-slate-50/50">
                        <div className="flex items-center justify-between mb-2">
                          {isEditing ? (
                            <div className="flex items-center gap-2 flex-1">
                              <Input
                                value={editedName}
                                onChange={(e) => setEditedName(e.target.value)}
                                className="h-8 text-sm flex-1"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleRenameCanonical(categoryKey, canonicalName);
                                  if (e.key === 'Escape') {
                                    setEditingCanonical(null);
                                    setEditedName('');
                                  }
                                }}
                              />
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 text-green-600"
                                onClick={() => handleRenameCanonical(categoryKey, canonicalName)}
                              >
                                <ChevronDown className="w-4 h-4 rotate-[-90deg]" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 text-red-500"
                                onClick={() => {
                                  setEditingCanonical(null);
                                  setEditedName('');
                                }}
                              >
                                <ChevronDown className="w-4 h-4 rotate-90" />
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-2">
                                <Tag className="w-4 h-4 text-slate-500" />
                                <span className="font-medium text-sm">{canonicalName}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 text-slate-500"
                                  onClick={() => {
                                    setEditingCanonical(canonicalName);
                                    setEditedName(canonicalName);
                                  }}
                                >
                                  <Edit2 className="w-3 h-3" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 text-red-500 hover:bg-red-50"
                                  onClick={() => handleDeleteCanonical(categoryKey, canonicalName)}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Aliases */}
                        {aliases.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2 pl-6">
                            {aliases.map((alias, idx) => (
                              <Badge
                                key={idx}
                                variant="secondary"
                                className="bg-slate-200 text-slate-700 gap-1 pr-1"
                              >
                                {alias}
                                <button
                                  onClick={() => handleDeleteAlias(categoryKey, canonicalName, idx)}
                                  className="hover:text-red-600"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </Badge>
                            ))}
                          </div>
                        )}

                        {/* Add Alias */}
                        {addingAliasFor?.category === categoryKey && addingAliasFor?.canonical === canonicalName ? (
                          <div className="flex gap-2 mt-2 pl-6">
                            <Input
                              value={newAliasName}
                              onChange={(e) => setNewAliasName(e.target.value)}
                              placeholder="Alias (eş anlamlı)..."
                              className="h-8 text-xs flex-1"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleAddAlias(canonicalName);
                                if (e.key === 'Escape') setAddingAliasFor(null);
                              }}
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 w-8 text-green-600"
                              onClick={() => handleAddAlias(canonicalName)}
                            >
                              <ChevronDown className="w-4 h-4 rotate-[-90deg]" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 w-8 text-red-500"
                              onClick={() => setAddingAliasFor(null)}
                            >
                              <ChevronDown className="w-4 h-4 rotate-90" />
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs mt-2 pl-6 text-slate-500"
                            onClick={() => setAddingAliasFor({ category: categoryKey, canonical: canonicalName })}
                          >
                            <Plus className="w-3 h-3 mr-1" />
                            Alias Ekle
                          </Button>
                        )}
                      </div>
                    );
                  })}

                  {/* Add Canonical */}
                  {addingCanonicalFor === categoryKey && (
                    <div className="flex gap-2">
                      <Input
                        value={newCanonicalName}
                        onChange={(e) => setNewCanonicalName(e.target.value)}
                        placeholder="Yeni zeyil türü adı..."
                        className="h-9 text-sm flex-1"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddCanonical();
                          if (e.key === 'Escape') setAddingCanonicalFor(null);
                        }}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-9 w-9 text-green-600"
                        onClick={handleAddCanonical}
                      >
                        <ChevronDown className="w-4 h-4 rotate-[-90deg]" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-9 w-9 text-red-500"
                        onClick={() => setAddingCanonicalFor(null)}
                      >
                        <ChevronDown className="w-4 h-4 rotate-90" />
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}