import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { DEFAULT_HEADERS } from './useReportHeaders';

const FIELDS = [
  { key: 'company', label: 'Şirket sütunu' },
  { key: 'policyCount', label: 'Adet sütunu' },
  { key: 'cancelCount', label: 'İptal Adet sütunu' },
  { key: 'cancelPremium', label: 'İptal Prim sütunu' },
  { key: 'netPremium', label: 'Net Prim sütunu' },
];

export default function HeaderEditDialog({ open, onOpenChange, headers, onSave }) {
  const [draft, setDraft] = useState(headers);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setDraft(headers);
  }, [open, headers]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tablo Başlıklarını Düzenle</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          {FIELDS.map((f) => (
            <div key={f.key} className="space-y-1">
              <Label className="text-xs text-muted-foreground">{f.label}</Label>
              <Input
                value={draft[f.key] ?? ''}
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setDraft(DEFAULT_HEADERS)}>Varsayılana Dön</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}