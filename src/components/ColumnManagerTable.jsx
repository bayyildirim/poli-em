import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { X, Edit2, Trash2, GripVertical } from 'lucide-react';
import { useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

export default function ColumnManagerTable({ 
  columnGroups, allDataKeys, visibleColumns, onGroupsChange, onColumnsChange,
  typeGroups, allPolicyTypes, onTypeGroupsChange
}) {
  const [editingGroup, setEditingGroup] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [draggingItem, setDraggingItem] = useState(null);
  const [draggingType, setDraggingType] = useState(null);
  const [activeTab, setActiveTab] = useState('fields'); // 'fields' | 'types'
  
  const sortedEntries = Object.entries(columnGroups).sort((a, b) => {
    const indexA = visibleColumns.findIndex(col => typeof col === 'object' && col.label === a[0]);
    const indexB = visibleColumns.findIndex(col => typeof col === 'object' && col.label === b[0]);
    return (indexA === -1 ? 999 : indexA) - (indexB === -1 ? 999 : indexB);
  });
  
  const [groups, setGroups] = useState(sortedEntries);

  // ---- Field groups logic ----
  const handleAddGroup = () => {
    if (newGroupName.trim()) {
      const newGroups = { ...columnGroups, [newGroupName]: [] };
      onGroupsChange(newGroups);
      onColumnsChange([...visibleColumns, { label: newGroupName, subColumns: [] }]);
      setNewGroupName('');
      setGroups(Object.entries(newGroups));
    }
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
      setGroups(Object.entries(newGroups));
    }
    setEditingGroup(null);
  };

  const handleDeleteGroup = (groupName) => {
    if (window.confirm(`"${groupName}" sütununu silmek istediğinize emin misiniz?`)) {
      const newGroups = { ...columnGroups };
      delete newGroups[groupName];
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.filter(c => !(typeof c === 'object' && c.label === groupName)));
      setGroups(Object.entries(newGroups));
    }
  };

  const handleDragStart = (e, systemCol) => setDraggingItem(systemCol);
  const handleDragOver = (e) => e.preventDefault();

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
      setGroups(Object.entries(newGroups));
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
      setGroups(Object.entries(newGroups));
    } else {
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.map(c => 
        typeof c === 'object' && c.label === groupName 
          ? { ...c, subColumns: newGroups[groupName] } 
          : c
      ));
      setGroups(Object.entries(newGroups));
    }
  };

  const getUsedSystemCols = () => {
    const used = new Set();
    groups.forEach(([_, subColumns]) => subColumns.forEach(col => used.add(col)));
    return used;
  };
  const usedCols = getUsedSystemCols();

  const handleDragEndGroups = (result) => {
    const { source, destination } = result;
    if (!destination || source.index === destination.index) return;
    const newGroups = Array.from(groups);
    const [moved] = newGroups.splice(source.index, 1);
    newGroups.splice(destination.index, 0, moved);
    setGroups(newGroups);
    onGroupsChange(Object.fromEntries(newGroups));
  };

  // ---- Type groups logic ----
  const getUsedTypes = () => {
    const used = new Set();
    Object.values(typeGroups || {}).forEach(types => types.forEach(t => used.add(t)));
    return used;
  };
  const usedTypes = getUsedTypes();

  const handleDropOnTypeGroup = (groupName) => {
    if (draggingType && !(typeGroups[groupName] || []).includes(draggingType)) {
      const newTypeGroups = { ...typeGroups };
      newTypeGroups[groupName] = [...(newTypeGroups[groupName] || []), draggingType];
      onTypeGroupsChange(newTypeGroups);
    }
    setDraggingType(null);
  };

  const handleRemoveTypeFromGroup = (groupName, typeName) => {
    const newTypeGroups = { ...typeGroups };
    newTypeGroups[groupName] = newTypeGroups[groupName].filter(t => t !== typeName);
    if (newTypeGroups[groupName].length === 0) {
      delete newTypeGroups[groupName];
    }
    onTypeGroupsChange(newTypeGroups);
  };

  const [newTypeGroupName, setNewTypeGroupName] = useState('');
  const handleAddTypeGroup = () => {
    if (newTypeGroupName.trim() && !typeGroups[newTypeGroupName]) {
      onTypeGroupsChange({ ...typeGroups, [newTypeGroupName]: [] });
      setNewTypeGroupName('');
    }
  };

  const handleDeleteTypeGroup = (groupName) => {
    if (window.confirm(`"${groupName}" tür grubunu silmek istediğinize emin misiniz?`)) {
      const newTypeGroups = { ...typeGroups };
      delete newTypeGroups[groupName];
      onTypeGroupsChange(newTypeGroups);
    }
  };

  return (
    <div className="space-y-4">
      {/* Tab switcher */}
      <div className="flex gap-2 border-b border-border pb-2">
        <button
          onClick={() => setActiveTab('fields')}
          className={`px-4 py-1.5 text-sm rounded-md font-medium transition-colors ${activeTab === 'fields' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}
        >
          Alan Sütunları
        </button>
        <button
          onClick={() => setActiveTab('types')}
          className={`px-4 py-1.5 text-sm rounded-md font-medium transition-colors ${activeTab === 'types' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}
        >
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
                    {groups.map(([groupName, subColumns], index) => (
                      <Draggable key={groupName} draggableId={groupName} index={index}>
                        {(provided) => (
                          <div ref={provided.innerRef} {...provided.draggableProps} className="overflow-x-auto border border-border rounded-lg bg-white">
                            <table className="w-full text-sm">
                              <tbody>
                                <tr className="border-b border-border hover:bg-muted/30">
                                  <td className="p-4 w-12 bg-muted/50">
                                    <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing">
                                      <GripVertical className="w-4 h-4 text-muted-foreground" />
                                    </div>
                                  </td>
                                  <td className="p-4 font-semibold text-foreground w-48 bg-muted/50">
                                    {editingGroup === groupName ? (
                                      <div className="flex gap-2">
                                        <Input value={editingName} onChange={(e) => setEditingName(e.target.value)} className="h-7 text-xs"
                                          onKeyPress={(e) => { if (e.key === 'Enter') handleRenameGroup(groupName, editingName); }} />
                                        <Button size="sm" className="h-7 text-xs px-2" onClick={() => handleRenameGroup(groupName, editingName)}>Kaydet</Button>
                                      </div>
                                    ) : (
                                      <div className="flex items-center justify-between">
                                        <span>{groupName}</span>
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
                                  </td>
                                  <td className="p-4 bg-red-50 border-l border-border min-h-[60px]" onDragOver={handleDragOver} onDrop={() => handleDropOnGroup(groupName)}>
                                    <div className="flex flex-wrap gap-2">
                                      {subColumns.length === 0 ? (
                                        <span className="text-muted-foreground text-xs italic">Sütun eklemek için sürükleyin</span>
                                      ) : subColumns.map(subCol => (
                                        <div key={subCol} className="inline-flex items-center gap-1.5 px-2 py-1 bg-red-100 text-red-700 rounded text-xs border border-red-200">
                                          <span>{subCol}</span>
                                          <Button variant="ghost" size="icon" className="h-4 w-4 p-0 hover:text-red-900" onClick={() => handleRemoveSubColumn(groupName, subCol)}>
                                            <X className="w-3 h-3" />
                                          </Button>
                                        </div>
                                      ))}
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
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
            <h3 className="font-semibold mb-3 text-sm text-muted-foreground">SİSTEM TARAFINDEN TANIMLANAN SÜTUNLAR (Ana sütunlara sürükleyin)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {allDataKeys.map((key) => {
                const isUsed = usedCols.has(key.key);
                return (
                  <div key={key.key} draggable onDragStart={(e) => handleDragStart(e, key.key)}
                    className={`p-3 rounded border cursor-move transition-all text-xs text-center ${isUsed ? 'bg-muted/30 border-border opacity-50 cursor-not-allowed' : 'bg-white border-border hover:bg-primary/5 hover:border-primary'}`}>
                    <p className="font-medium truncate">{key.key}</p>
                    {!isUsed && <p className="text-muted-foreground text-xs mt-1">Sürükle</p>}
                    {isUsed && <p className="text-muted-foreground text-xs mt-1">Kullanılıyor</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'types' && (
        <div className="space-y-6">
          <div>
            <h3 className="font-semibold mb-3 text-sm">TÜR GRUPLARI</h3>
            <p className="text-xs text-muted-foreground mb-3">Birden fazla poliçe türünü tek bir sütun altında birleştirin. Tabloda o sütun için eşleşen türün değeri gösterilir.</p>
            <div className="space-y-2">
              {Object.entries(typeGroups || {}).map(([groupName, types]) => (
                <div key={groupName} className="border border-border rounded-lg bg-white overflow-hidden">
                  <div className="flex items-center gap-2 p-3 bg-muted/50">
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
                          <Button variant="ghost" size="icon" className="h-4 w-4 p-0 hover:text-blue-900" onClick={() => handleRemoveTypeFromGroup(groupName, typeName)}>
                            <X className="w-3 h-3" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 border border-border rounded-lg bg-muted/20">
            <p className="text-sm font-medium mb-2">Yeni Tür Grubu Ekle</p>
            <div className="flex gap-2">
              <Input placeholder="Grup adı (örn: Araç Sigortası)..." value={newTypeGroupName} onChange={(e) => setNewTypeGroupName(e.target.value)} className="text-sm h-8"
                onKeyPress={(e) => { if (e.key === 'Enter') handleAddTypeGroup(); }} />
              <Button size="sm" onClick={handleAddTypeGroup} className="h-8">Ekle</Button>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-3 text-sm text-muted-foreground">SİSTEM TARAFINDEN TANIMLANAN TÜR ADLARI (Tür gruplarına sürükleyin)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {(allPolicyTypes || []).map((pt) => {
                const isUsed = usedTypes.has(pt.name);
                return (
                  <div key={pt.id} draggable onDragStart={(e) => setDraggingType(pt.name)}
                    className={`p-3 rounded border cursor-move transition-all text-xs text-center ${isUsed ? 'bg-muted/30 border-border opacity-50 cursor-not-allowed' : 'bg-white border-border hover:bg-blue-50 hover:border-blue-400'}`}>
                    <p className="font-medium truncate">{pt.name}</p>
                    {pt.company_name && <p className="text-muted-foreground text-xs mt-0.5 truncate">{pt.company_name}</p>}
                    {!isUsed && <p className="text-muted-foreground text-xs mt-1">Sürükle</p>}
                    {isUsed && <p className="text-green-600 text-xs mt-1">Kullanılıyor</p>}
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