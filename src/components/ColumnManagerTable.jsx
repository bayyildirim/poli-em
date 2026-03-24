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
  const [draggedColumns, setDraggedColumns] = useState(visibleColumns);

  const handleAddGroup = () => {
    if (newGroupName.trim()) {
      const newGroups = { ...columnGroups, [newGroupName]: [] };
      onGroupsChange(newGroups);
      onColumnsChange([...visibleColumns, { label: newGroupName, subColumns: [] }]);
      setNewGroupName('');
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
    }
    setEditingGroup(null);
  };

  const handleDeleteGroup = (groupName) => {
    if (window.confirm(`"${groupName}" sütununu silmek istediğinize emin misiniz?`)) {
      const newGroups = { ...columnGroups };
      delete newGroups[groupName];
      onGroupsChange(newGroups);
      onColumnsChange(visibleColumns.filter(c => !(typeof c === 'object' && c.label === groupName)));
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

  const getUsedSystemCols = () => {
    const used = new Set();
    Object.values(columnGroups).forEach(cols => {
      cols.forEach(col => used.add(col));
    });
    return used;
  };

  const usedCols = getUsedSystemCols();

  const handleDragEndColumns = (result) => {
    const { source, destination } = result;
    if (!destination || (source.index === destination.index && source.droppableId === destination.droppableId)) return;

    const newColumns = Array.from(draggedColumns);
    const [moved] = newColumns.splice(source.index, 1);
    newColumns.splice(destination.index, 0, moved);
    setDraggedColumns(newColumns);
    onColumnsChange(newColumns);
  };

  return (
    <div className="space-y-6">
      {/* Sütun Sıralaması */}
      <div>
        <h3 className="font-semibold mb-3 text-sm">SÜTUN SIRALAMASI</h3>
        <DragDropContext onDragEnd={handleDragEndColumns}>
          <Droppable droppableId="columns-list">
            {(provided) => (
              <div
                {...provided.droppableProps}
                ref={provided.innerRef}
                className="space-y-2 p-4 border border-border rounded-lg bg-muted/20"
              >
                {draggedColumns.map((col, index) => {
                  const label = typeof col === 'string' ? 
                    { file_name: 'Dosya', branch_name: 'Şube', company_name: 'Şirket', policy_type_name: 'Tür' }[col] : 
                    col.label;
                  
                  return (
                    <Draggable key={typeof col === 'string' ? col : col.label} draggableId={typeof col === 'string' ? col : col.label} index={index}>
                      {(provided) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          className="flex items-center gap-2 p-3 bg-white border border-border rounded-lg hover:bg-muted/30"
                        >
                          <div {...provided.dragHandleProps}>
                            <GripVertical className="w-4 h-4 text-muted-foreground" />
                          </div>
                          <span className="flex-1 font-medium text-sm">{label}</span>
                        </div>
                      )}
                    </Draggable>
                  );
                })}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      </div>

      {/* Ana Sütunlar Tablosu */}
      <div>
        <h3 className="font-semibold mb-3 text-sm">ANA SÜTUNLAR</h3>
        <div className="overflow-x-auto border border-border rounded-lg">
          <table className="w-full text-sm">
            <tbody>
              {Object.entries(columnGroups).map(([groupName, subColumns]) => (
                <tr key={groupName} className="border-b border-border hover:bg-muted/30">
                  {/* Ana Sütun Adı */}
                  <td className="p-4 font-semibold text-foreground w-40 bg-muted/50">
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

                  {/* Sistem Sütunları (Alt sütunlar) */}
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
              ))}
            </tbody>
          </table>
        </div>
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