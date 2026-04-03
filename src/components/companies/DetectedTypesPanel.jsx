import { AlertCircle, Plus, Tag } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function DetectedTypesPanel({ types, onAssign }) {
  return (
    <Card className="border-0 shadow-sm sticky top-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-500" />
          SİSTEMİN BULDUĞU TÜRLER
          <Badge variant="secondary">{types.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 max-h-[75vh] overflow-y-auto">
        {types.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <Tag className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Atama bekleyen tür yok</p>
          </div>
        ) : (
          types.map((pt) => (
            <div key={pt.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
              <div>
                <p className="font-medium text-sm break-words">{pt.display_name || pt.name}</p>
                <p className="text-xs text-muted-foreground mt-1">{pt.company_name || 'Şirket yok'}</p>
                {pt.description && (
                  <p className="text-xs text-muted-foreground mt-1 break-words">{pt.description}</p>
                )}
              </div>
              <Button size="sm" variant="outline" className="w-full text-amber-700 border-amber-200 hover:bg-amber-100" onClick={() => onAssign(pt)}>
                <Plus className="w-3.5 h-3.5 mr-1" /> ANA TÜR ATA
              </Button>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}