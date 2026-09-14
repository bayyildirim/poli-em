import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { STANDARD_FIELD_OPTIONS } from './patternFields';

export default function PatternFormDialog({ pattern, companies, mainTypes, onClose, onSaved }) {
  const [form, setForm] = useState({
    field_key: pattern?.field_key || 'police_no',
    pattern: pattern?.pattern || '',
    flags: pattern?.flags || 'i',
    group: pattern?.group ?? 1,
    value_type: pattern?.value_type || 'text',
    company_id: pattern?.company_id || '',
    policy_type_name: pattern?.policy_type_name || '',
    priority: pattern?.priority ?? 0,
    notes: pattern?.notes || '',
  });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  const handleSave = async () => {
    if (!form.pattern.trim()) { toast.error('Regex kalıbı boş olamaz'); return; }
    try { new RegExp(form.pattern, form.flags || 'i'); } catch (e) { toast.error('Geçersiz regex: ' + e.message); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        group: Number(form.group) || 1,
        priority: Number(form.priority) || 0,
        company_name: companies.find(c => c.id === form.company_id)?.name || null,
        is_active: true,
      };
      if (pattern?.id) await base44.entities.ExtractionPattern.update(pattern.id, payload);
      else await base44.entities.ExtractionPattern.create(payload);
      toast.success('Kalıp kaydedildi');
      onSaved?.();
      onClose();
    } catch (e) {
      toast.error('Hata: ' + (e?.response?.data?.error || e.message));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{pattern?.id ? 'Kalıbı Düzenle' : 'Yeni Kalıp'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Alan</Label>
            <Select value={form.field_key} onValueChange={v => set('field_key', v)}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STANDARD_FIELD_OPTIONS.map(f => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Regex kalıbı (değer parantez içinde)</Label>
            <Input value={form.pattern} onChange={e => set('pattern', e.target.value)} placeholder="Poliçe No[^0-9]{0,20}(\d[\d/-]{5,})" className="font-mono text-xs" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-xs">Bayraklar</Label>
              <Input value={form.flags} onChange={e => set('flags', e.target.value)} className="text-sm" />
            </div>
            <div>
              <Label className="text-xs">Grup</Label>
              <Input type="number" value={form.group} onChange={e => set('group', e.target.value)} className="text-sm" />
            </div>
            <div>
              <Label className="text-xs">Sıra</Label>
              <Input type="number" value={form.priority} onChange={e => set('priority', e.target.value)} className="text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Değer tipi</Label>
              <Select value={form.value_type} onValueChange={v => set('value_type', v)}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Metin</SelectItem>
                  <SelectItem value="date">Tarih</SelectItem>
                  <SelectItem value="currency">Tutar</SelectItem>
                  <SelectItem value="number">Sayı</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Şirket (boş = tümü)</Label>
              <Select value={form.company_id || 'all'} onValueChange={v => set('company_id', v === 'all' ? '' : v)}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm şirketler</SelectItem>
                  {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Ana tür (boş = tümü)</Label>
            <Select value={form.policy_type_name || 'all'} onValueChange={v => set('policy_type_name', v === 'all' ? '' : v)}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm türler</SelectItem>
                {mainTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Not</Label>
            <Input value={form.notes} onChange={e => set('notes', e.target.value)} className="text-sm" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>İptal</Button>
          <Button onClick={handleSave} disabled={saving}>Kaydet</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}