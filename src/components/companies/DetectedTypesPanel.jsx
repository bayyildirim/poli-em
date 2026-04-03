import { AlertCircle, Tag, Trash2, ExternalLink } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useState } from 'react';

export default function DetectedTypesPanel({ types, mainTypes = [], onAssignType, onDeleteType }) {
  const [selectedTargets, setSelectedTargets] = useState({});
  return (
    <Card className="border-0 shadow-sm sticky top-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-500" />
          SİSTEMİN BULDUĞU ZEYİL TÜRLERİ
          <Badge variant="secondary">{types.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 max-h-[75vh] overflow-y-auto">
        {types.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <Tag className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Bulunan yeni zeyil türü yok</p>
          </div>
        ) : (
          types.map((item) => (
            <div key={item.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-3">
              <div>
                <p className="font-medium text-sm break-words uppercase">{item.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{item.count} kayıt</p>
                {item.examples?.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1 break-words">
                    Örnek: {item.examples.join(', ')}
                  </p>
                )}
                {item.files?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {item.files.map((file) => (
                      <a
                        key={file.url}
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {file.name}
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Select
                  value={selectedTargets[item.id] || ''}
                  onValueChange={(value) => setSelectedTargets((prev) => ({ ...prev, [item.id]: value }))}
                >
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue placeholder="Ana zeyil türü seç" />
                  </SelectTrigger>
                  <SelectContent>
                    {mainTypes.map((type) => (
                      <SelectItem key={type} value={type}>{type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="h-8 flex-1 text-xs"
                    onClick={() => selectedTargets[item.id] && onAssignType?.(item.value, selectedTargets[item.id])}
                    disabled={!selectedTargets[item.id]}
                  >
                    Ana zeyil türüne ata
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2 text-xs text-red-600 border-red-200 hover:bg-red-50"
                    onClick={() => window.confirm(`\"${item.value}\" değerini tüm sistemden silmek istediğinize emin misiniz?`) && onDeleteType?.(item.value)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}