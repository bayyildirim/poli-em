import { AlertCircle, Tag } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function DetectedTypesPanel({ types }) {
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
          types.map((item, index) => (
            <div key={`${item.value}-${index}`} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
              <div>
                <p className="font-medium text-sm break-words uppercase">{item.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{item.count} kayıt</p>
                {item.examples?.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1 break-words">
                    Örnek: {item.examples.join(', ')}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}