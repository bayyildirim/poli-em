import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { X, Edit2, Trash2, GripVertical } from 'lucide-react';
import { useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

export default function ColumnManagerTable({ columnGroups, allDataKeys, visibleColumns, onGroupsChange, onColumnsChange }) {
  const [editingGroup, setEditingGroup] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [draggingItem, setDraggingItem] = useState(null);
  
  // Sırayı visibleColumns'a göre düzenle
  const sortedEntries = Object.entries(columnGroups).sort((a, b) => {
    const indexA = visibleColumns.findIndex(col => typeof col === 'object' && col.label === a[0]);
    const indexB = visibleColumns.findIndex(col => typeof col === 'object' && col.label === b[0]);
    return (indexA === -1 ? 999 : indexA) - (indexB === -1 ? 999 : indexB);
  });
  
  const [groups, setGroups] = useState(sortedEntries);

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

  const handleDragStart = (e, systemCol) => {
    setDraggingItem(systemCol);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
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
    groups.forEach(([_, subColumns]) => {
      subColumns.forEach(col => used.add(col));
    });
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

    const newColumnGroups = Object.fromEntries(newGroups);
    onGroupsChange(newColumnGroups);
  };

  return (
    <div className="space-y-6">
      {/* Ana Sütunlar Tablosu */}
      <div>
        <h3 className="font-semibold mb-3 text-sm">ANA SÜTUNLAR</h3>
        <DragDropContext onDragEnd={handleDragEndGroups}>
          <Droppable droppableId="groups-list">
            {(provided) => (
              <div
                {...provided.droppableProps}
                ref={provided.innerRef}
                className="space-y-2"
              >
                {groups.map(([groupName, subColumns], index) => (
                  <Draggable key={groupName} draggableId={groupName} index={index}>
                    {(provided) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.draggableProps}
                        className="overflow-x-auto border border-border rounded-lg bg-white"
                      >
                        <table className="w-full text-sm">
                          <tbody>
                            <tr className="border-b border-border hover:bg-muted/30">
                              <td className="p-4 font-semibold text-foreground w-12 bg-muted/50">
                                <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing">
                                  <GripVertical className="w-4 h-4 text-muted-foreground" />
                                </div>
                              </td>
                              
                              <td className="p-4 font-semibold text-foreground w-48 bg-muted/50">
                                {editingGroup === groupName ? (
                                  <div className="flex gap-2">
                                    <Input
                                      value={editingName}
                                      onChange={(e) => setEditingName(e.target.value)}
                                      className="h-7 text-xs"
                                      onKeyPress={(e) => {
                                        if (e.key === 'Enter') handleRenameGroup(groupName, editingName);
                                      }}
                                    />
                                    <Button
                                      size="sm"
                                      className="h-7 text-xs px-2"
                                      onClick={() => handleRenameGroup(groupName, editingName)}
                                    >
                                      Kaydet
                                    </Button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between">
                                    <span>{groupName}</span>
                                    <div className="flex gap-1">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 w-6 p-0"
                                        onClick={() => {
                                          setEditingGroup(groupName);
                                          setEditingName(groupName);
                                        }}
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 w-6 p-0 text-red-500"
                                        onClick={() => handleDeleteGroup(groupName)}
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </td>

                              <td 
                                className="p-4 bg-red-50 border-l border-border min-h-[60px]"
                                onDragOver={handleDragOver}
                                onDrop={() => handleDropOnGroup(groupName)}
                              >
                                <div className="flex flex-wrap gap-2">
                                  {subColumns.length === 0 ? (
                                    <span className="text-muted-foreground text-xs italic">Sütun eklemek için sürükleyin</span>
                                  ) : (
                                    subColumns.map(subCol => (
                                      <div
                                        key={subCol}
                                        className="inline-flex items-center gap-1.5 px-2 py-1 bg-red-100 text-red-700 rounded text-xs border border-red-200"
                                      >
                                        <span>{subCol}</span>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-4 w-4 p-0 hover:text-red-900"
                                          onClick={() => handleRemoveSubColumn(groupName, subCol)}
                                        >
                                          <X className="w-3 h-3" />
                                        </Button>
                                      </div>
                                    ))
                                  )}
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

      {/* Yeni Ana Sütun Ekle */}
      <div className="p-4 border border-border rounded-lg bg-muted/20">
        <p className="text-sm font-medium mb-2">Yeni Ana Sütun Ekle</p>
        <div className="flex gap-2">
          <Input
            placeholder="Sütun adı..."
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            className="text-sm h-8"
            onKeyPress={(e) => {
              if (e.key === 'Enter') handleAddGroup();
            }}
          />
          <Button size="sm" onClick={handleAddGroup} className="h-8">
            Ekle
          </Button>
        </div>
      </div>

      {/* Sistem Tanımlı Sütunlar */}
      <div>
        <h3 className="font-semibold mb-3 text-sm text-muted-foreground">SİSTEM TARAFINDEN TANIMLANAN SÜTUNLAR (Ana sütunlara sürükleyin)</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {allDataKeys.map((key) => {
            const isUsed = usedCols.has(key.key);
            return (
              <div
                key={key.key}
                draggable
                onDragStart={(e) => handleDragStart(e, key.key)}
                className={`p-3 rounded border cursor-move transition-all text-xs text-center ${
                  isUsed
                    ? 'bg-muted/30 border-border opacity-50 cursor-not-allowed'
                    : 'bg-white border-border hover:bg-primary/5 hover:border-primary'
                }`}
              >
                <p className="font-medium truncate">{key.key}</p>
                {!isUsed && <p className="text-muted-foreground text-xs mt-1">Sürükle</p>}
                {isUsed && <p className="text-muted-foreground text-xs mt-1">Kullanılıyor</p>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}