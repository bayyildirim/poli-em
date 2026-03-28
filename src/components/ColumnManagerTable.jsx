import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { X, Edit2, Trash2, GripVertical } from 'lucide-react';
import { useState, useEffect } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

export default function ColumnManagerTable({ 
  columnGroups, allDataKeys, visibleColumns, onGroupsChange, onColumnsChange,
  typeGroups, allPolicyTypes, onTypeGroupsChange
}) {
  const [editingGroup, setEditingGroup] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newTypeGroupName, setNewTypeGroupName] = useState('');
  const [draggingItem, setDraggingItem] = useState(null);
  const [draggingType, setDraggingType] = useState(null);
  const [activeTab, setActiveTab] = useState('fields');
  const [typeSearch, setTypeSearch] = useState('');

  // Ordered list of group names for drag-and-drop reordering
  const [groupOrder, setGroupOrder] = useState(() =>
    Object.keys(columnGroups).sort((a, b) => {
      const ia = visibleColumns.findIndex(c => typeof c === 'object' && c.label === a);
      const ib = visibleColumns.findIndex(c => typeof c === 'object' && c.label === b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    })
  );

  // Keep groupOrder in sync when columnGroups keys change (add/remove)
  useEffect(() => {
    const keys = Object.keys(columnGroups);
    setGroupOrder(prev => {
      const kept = prev.filter(k => keys.includes(k));
      const added = keys.filter(k => !prev.includes(k));
      return [...kept, ...added];
    });
  }, [JSON.stringify(Object.keys(columnGroups).sort())]);

  const orderedGroups = groupOrder
    .filter(name => columnGroups[name] !== undefined)
    .map(name => [name, columnGroups[name]]);

  // ---- Field groups ----
  const handleAddGroup = () => {
    if (!newGroupName.trim()) return;
    const newGroups = { ...columnGroups, [newGroupName]: [] };
    onGroupsChange(newGroups);
    onColumnsChange([...visibleColumns, { label: newGroupName, subColumns: [] }]);
    setNewGroupName('');
  };

  const handleRenameGroup = (oldName, newName) => {
    if (newName.trim() && newName !== oldName) {
      const newGroups = { ...columnGroups };
      newGroups[newName] = newGroups[oldName];
      delete newGroups[oldName];
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.map(c =>
        typeof c === 'object' && c.label === oldName ? { ...c, label: newName } : c
      ));
      setGroupOrder(prev => prev.map(k => k === oldName ? newName : k));
    }
    setEditingGroup(null);
  };

  const handleDeleteGroup = (groupName) => {
    if (!window.confirm(`"${groupName}" sütununu silmek istediğinize emin misiniz?`)) return;
    const newGroups = { ...columnGroups };
    delete newGroups[groupName];
    onGroupsChange(newGroups);
    onColumnsChange(visibleColumns.filter(c => !(typeof c === 'object' && c.label === groupName)));
  };

  const handleDropOnGroup = (groupName) => {
    if (draggingItem && !columnGroups[groupName]?.includes(draggingItem)) {
      const newGroups = { ...columnGroups };
      newGroups[groupName] = [...(newGroups[groupName] || []), draggingItem];
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.map(c =>
        typeof c === 'object' && c.label === groupName
          ? { ...c, subColumns: newGroups[groupName] }
          : c
      ));
    }
    setDraggingItem(null);
  };

  const handleRemoveSubColumn = (groupName, subCol) => {
    const newGroups = { ...columnGroups };
    newGroups[groupName] = newGroups[groupName].filter(sc => sc !== subCol);
    if (newGroups[groupName].length === 0) {
      delete newGroups[groupName];
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.filter(c => !(typeof c === 'object' && c.label === groupName)));
    } else {
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.map(c =>
        typeof c === 'object' && c.label === groupName
          ? { ...c, subColumns: newGroups[groupName] }
          : c
      ));
    }
  };

  const handleDragEndGroups = (result) => {
    const { source, destination } = result;
    if (!destination || source.index === destination.index) return;
    const newOrder = Array.from(groupOrder.filter(k => columnGroups[k] !== undefined));
    const [moved] = newOrder.splice(source.index, 1);
    newOrder.splice(destination.index, 0, moved);
    setGroupOrder(newOrder);
    // Rebuild columnGroups in new order
    const reordered = {};
    newOrder.forEach(k => { reordered[k] = columnGroups[k]; });
    onGroupsChange(reordered);
    // Reorder visibleColumns based on new group order
    const reorderedCols = [];
    visibleColumns.forEach(c => {
      if (typeof c === 'string') {
        reorderedCols.push(c);
      } else if (typeof c === 'object') {
        if (newOrder.includes(c.label)) {
          reorderedCols.push(c);
        }
      }
    });
    // Sort groups by newOrder
    reorderedCols.sort((a, b) => {
      if (typeof a === 'string' || typeof b === 'string') return 0;
      const aIdx = newOrder.indexOf(a.label);
      const bIdx = newOrder.indexOf(b.label);
      return aIdx - bIdx;
    });
    onColumnsChange(reorderedCols);
  };

  const usedCols = new Set(Object.values(columnGroups).flat());

  // ---- Type groups ----
  const usedTypes = new Set(Object.values(typeGroups || {}).flat().map(t => t.toLowerCase()));
  const allPolicyTypesArray = Array.isArray(allPolicyTypes) ? allPolicyTypes : [];
  const filteredPolicyTypes = allPolicyTypesArray
    .filter(pt => pt && pt.name && pt.id) // Güvenlik kontrolü
    .filter((pt) => {
      const normalizedName = String(pt?.name || '').trim().toLocaleLowerCase('tr-TR');
      if (!normalizedName || normalizedName === 'diğer') return false;

      const search = typeSearch.trim().toLocaleLowerCase('tr-TR');
      if (!search) return true;

      return [pt.name, pt.company_name]
        .filter(Boolean)
        .some((value) => value.toLocaleLowerCase('tr-TR').includes(search));
    });

  const handleDropOnTypeGroup = (groupName) => {
    if (draggingType && !(typeGroups[groupName] || []).some(t => t.toLowerCase() === draggingType.toLowerCase())) {
      onTypeGroupsChange({ ...typeGroups, [groupName]: [...(typeGroups[groupName] || []), draggingType] });
    }
    setDraggingType(null);
  };

  const handleRemoveTypeFromGroup = (groupName, typeName) => {
    const updated = { ...typeGroups };
    updated[groupName] = updated[groupName].filter(t => t !== typeName);
    if (updated[groupName].length === 0) delete updated[groupName];
    onTypeGroupsChange(updated);
  };

  const handleAddTypeGroup = () => {
    if (newTypeGroupName.trim() && !typeGroups[newTypeGroupName]) {
      onTypeGroupsChange({ ...typeGroups, [newTypeGroupName]: [] });
      setNewTypeGroupName('');
    }
  };

  const handleDeleteTypeGroup = (groupName) => {
    if (!window.confirm(`"${groupName}" tür grubunu silmek istediğinize emin misiniz?`)) return;
    const updated = { ...typeGroups };
    delete updated[groupName];
    onTypeGroupsChange(updated);
  };

  const handleDragOver = (e) => e.preventDefault();

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-border pb-2">
        <button onClick={() => setActiveTab('fields')}
          className={`px-4 py-1.5 text-sm rounded-md font-medium transition-colors ${activeTab === 'fields' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
          Alan Sütunları
        </button>
        <button onClick={() => setActiveTab('types')}
          className={`px-4 py-1.5 text-sm rounded-md font-medium transition-colors ${activeTab === 'types' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
          Tür Grupları
        </button>
      </div>

      {activeTab === 'fields' && (
        <div className="space-y-6">
          <div>
            <h3 className="font-semibold mb-3 text-sm">ANA SÜTUNLAR</h3>
            <DragDropContext onDragEnd={handleDragEndGroups}>
              <Droppable droppableId="groups-list">
                {(provided) => (
                  <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-2">
                    {orderedGroups.map(([groupName, subColumns], index) => (
                      <Draggable key={groupName} draggableId={groupName} index={index}>
                        {(provided) => (
                          <div ref={provided.innerRef} {...provided.draggableProps} className="border border-border rounded-lg bg-white overflow-hidden">
                            <div className="flex items-stretch">
                              <div {...provided.dragHandleProps} className="flex items-center px-3 bg-muted/50 cursor-grab active:cursor-grabbing border-r border-border">
                                <GripVertical className="w-4 h-4 text-muted-foreground" />
                              </div>
                              <div className="flex items-center px-4 py-3 font-semibold text-foreground w-48 bg-muted/50 border-r border-border shrink-0">
                                {editingGroup === groupName ? (
                                  <div className="flex gap-1 w-full">
                                    <Input value={editingName} onChange={(e) => setEditingName(e.target.value)} className="h-7 text-xs"
                                      onKeyPress={(e) => { if (e.key === 'Enter') handleRenameGroup(groupName, editingName); }} />
                                    <Button size="sm" className="h-7 text-xs px-2 shrink-0" onClick={() => handleRenameGroup(groupName, editingName)}>Kaydet</Button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between w-full">
                                    <span className="text-sm">{groupName}</span>
                                    <div className="flex gap-1">
                                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => { setEditingGroup(groupName); setEditingName(groupName); }}>
                                        <Edit2 className="w-3 h-3" />
                                      </Button>
                                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-red-500" onClick={() => handleDeleteGroup(groupName)}>
                                        <Trash2 className="w-3 h-3" />
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </div>
                              <div className="flex-1 p-3 bg-red-50 min-h-[52px]" onDragOver={handleDragOver} onDrop={() => handleDropOnGroup(groupName)}>
                                <div className="flex flex-wrap gap-2">
                                  {subColumns.length === 0 ? (
                                    <span className="text-muted-foreground text-xs italic">Sütun eklemek için sürükleyin</span>
                                  ) : subColumns.map(subCol => (
                                    <div key={subCol} className="inline-flex items-center gap-1.5 px-2 py-1 bg-red-100 text-red-700 rounded text-xs border border-red-200">
                                      <span>{subCol}</span>
                                      <button className="hover:text-red-900" onClick={() => handleRemoveSubColumn(groupName, subCol)}>
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          </div>

          <div className="p-4 border border-border rounded-lg bg-muted/20">
            <p className="text-sm font-medium mb-2">Yeni Ana Sütun Ekle</p>
            <div className="flex gap-2">
              <Input placeholder="Sütun adı..." value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} className="text-sm h-8"
                onKeyPress={(e) => { if (e.key === 'Enter') handleAddGroup(); }} />
              <Button size="sm" onClick={handleAddGroup} className="h-8">Ekle</Button>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-3 text-sm text-muted-foreground">SİSTEM SÜTUNLARI (Ana sütunlara sürükleyin)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {allDataKeys.map((key) => {
                const isUsed = usedCols.has(key.key);
                return (
                  <div key={key.key} draggable={!isUsed} onDragStart={() => setDraggingItem(key.key)}
                    className={`p-3 rounded border text-xs text-center transition-all ${isUsed ? 'bg-muted/30 border-border opacity-50 cursor-not-allowed' : 'bg-white border-border hover:bg-primary/5 hover:border-primary cursor-move'}`}>
                    <p className="font-medium truncate">{key.key}</p>
                    <p className={`text-xs mt-1 ${isUsed ? 'text-muted-foreground' : 'text-muted-foreground'}`}>{isUsed ? 'Kullanılıyor' : 'Sürükle'}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'types' && (
        <div className="space-y-6">
          <div className="sticky top-0 z-10 space-y-4 bg-background pb-4">
            <div>
              <h3 className="font-semibold mb-3 text-sm">ANA TÜRLER (Global)</h3>
              <p className="text-xs text-muted-foreground mb-3">Bütün şirketlerde kullanılacak ana türleri tanımlayın.</p>
              <div className="space-y-2 max-h-[28vh] overflow-y-auto pr-1">
                {Object.entries(typeGroups || {}).map(([groupName, types]) => (
                  <div key={groupName} className="border border-border rounded-lg bg-white overflow-hidden">
                    <div className="flex items-center gap-2 p-3 bg-muted/50 border-b border-border">
                      <span className="font-semibold text-sm flex-1">{groupName}</span>
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-red-500" onClick={() => handleDeleteTypeGroup(groupName)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <div className="p-3 bg-blue-50 min-h-[50px]" onDragOver={handleDragOver} onDrop={() => handleDropOnTypeGroup(groupName)}>
                      <div className="flex flex-wrap gap-2">
                        {types.length === 0 ? (
                          <span className="text-muted-foreground text-xs italic">Tür eklemek için sürükleyin</span>
                        ) : types.map(typeName => (
                          <div key={typeName} className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs border border-blue-200">
                            <span>{typeName}</span>
                            <button className="hover:text-blue-900" onClick={() => handleRemoveTypeFromGroup(groupName, typeName)}>
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border border-border rounded-lg bg-muted/20">
              <p className="text-sm font-medium mb-2">Yeni Ana Tür Ekle</p>
              <div className="flex gap-2">
                <Input placeholder="Ana tür adı (örn: Araç Sigortaları, Sağlık Sigortaları)..." value={newTypeGroupName} onChange={(e) => setNewTypeGroupName(e.target.value)} className="text-sm h-8"
                  onKeyPress={(e) => { if (e.key === 'Enter') handleAddTypeGroup(); }} />
                <Button size="sm" onClick={handleAddTypeGroup} className="h-8">Ekle</Button>
              </div>
            </div>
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
                  <div key={pt.id} draggable={!isUsed} onDragStart={() => setDraggingType(pt.name)}
                    className={`p-3 rounded border text-xs text-left transition-all ${isUsed ? 'bg-muted/30 border-border opacity-50 cursor-not-allowed' : 'bg-white border-border hover:bg-blue-50 hover:border-blue-400 cursor-move'}`}>
                    <p className="font-medium whitespace-normal break-words leading-5" title={pt.name}>{pt.name}</p>
                    {pt.company_name && <p className="text-muted-foreground text-xs mt-1 whitespace-normal break-words leading-4" title={pt.company_name}>{pt.company_name}</p>}
                    <p className={`text-xs mt-2 ${isUsed ? 'text-green-600' : 'text-muted-foreground'}`}>{isUsed ? 'Kullanılıyor' : 'Sürükle'}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}