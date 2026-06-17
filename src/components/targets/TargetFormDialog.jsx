import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { QUICK_RANGES, getQuickRange } from '@/lib/targetUtils';
import { toast } from 'sonner';

const emptyForm = {
  branch_id: '', title: '', company_id: '', main_category: '', product_code: '',
  target_count: '', target_premium: '', start_date: '', end_date: '',
  allow_comparison: false, is_active: true,
};

export default function TargetFormDialog({ open, onClose, onSave, branches, companies, mainCategories, editing, currentUserEmail }) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) {
      setForm({
        ...emptyForm,
        ...editing,
        target_count: editing.target_count || '',
        target_premium: editing.target_premium || '',
      });
    } else {
      setForm(emptyForm);
    }
  }, [editing, open]);

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  // Sadece "ŞUBE" geçen veya "TSY" ile başlayan şubeler
  const eligibleBranches = (branches || []).filter(b => {
    const n = (b.name || '').toLocaleUpperCase('tr-TR');
    if (n.includes('EĞİTİM')) return false;
    return n.includes('ŞUBE') || n.startsWith('TSY');
  });

  const applyQuick = (key) => {
    const r = getQuickRange(key);
    if (r) setForm(prev => ({ ...prev, start_date: r.start, end_date: r.end }));
  };

  const handleSave = async () => {
    if (!form.branch_id) return toast.error('Şube seçin');
    if (!form.start_date || !form.end_date) return toast.error('Tarih aralığı seçin');
    if (!form.target_count && !form.target_premium) return toast.error('En az bir hedef (adet veya prim) girin');

    setSaving(true);
    const company = companies.find(c => c.id === form.company_id);
    const common = {
      title: form.title?.trim() || '',
      company_id: form.company_id || '',
      company_name: company?.name || '',
      main_category: form.main_category || '',
      product_code: form.product_code?.trim() || '',
      target_count: form.target_count ? Number(form.target_count) : 0,
      target_premium: form.target_premium ? Number(form.target_premium) : 0,
      start_date: form.start_date,
      end_date: form.end_date,
      allow_comparison: !!form.allow_comparison,
      is_active: form.is_active !== false,
      created_by_email: editing?.created_by_email || currentUserEmail,
    };

    // "Tümü" seçilirse uygun her şube için ayrı hedef oluştur
    const targetBranches = form.branch_id === '__all__'
      ? eligibleBranches
      : eligibleBranches.filter(b => b.id === form.branch_id);

    for (const branch of targetBranches) {
      await onSave({ ...common, branch_id: branch.id, branch_name: branch.name || '' }, editing?.id);
    }
    setSaving(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Hedefi Düzenle' : 'Yeni Hedef'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs mb-1.5 block">Şube <span className="text-red-500">*</span></Label>
            <Select value={form.branch_id} onValueChange={(v) => set('branch_id', v)}>
              <SelectTrigger><SelectValue placeholder="Şube seçin" /></SelectTrigger>
              <SelectContent>
                {!editing && <SelectItem value="__all__">Tümü (Şube + TSY)</SelectItem>}
                {eligibleBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">Başlık (opsiyonel)</Label>
            <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Örn: Doğa Sigorta Kasko Hedefi" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1.5 block">Şirket (opsiyonel)</Label>
              <Select value={form.company_id || 'all'} onValueChange={(v) => set('company_id', v === 'all' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Tüm şirketler" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm şirketler</SelectItem>
                  {companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1.5 block">Ürün / Ana Tür (opsiyonel)</Label>
              <Select value={form.main_category || 'all'} onValueChange={(v) => set('main_category', v === 'all' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Tüm türler" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm türler</SelectItem>
                  {mainCategories.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">Ürün Kodu (opsiyonel)</Label>
            <Input value={form.product_code} onChange={(e) => set('product_code', e.target.value)} placeholder="örn: 340 — poliçe açıklamasında aranır" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1.5 block">Adet Hedefi</Label>
              <Input type="number" value={form.target_count} onChange={(e) => set('target_count', e.target.value)} placeholder="örn: 4" />
            </div>
            <div>
              <Label className="text-xs mb-1.5 block">Prim Hedefi (₺)</Label>
              <Input type="number" value={form.target_premium} onChange={(e) => set('target_premium', e.target.value)} placeholder="örn: 50000" />
            </div>
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">Hızlı Aralık</Label>
            <div className="flex flex-wrap gap-2">
              {QUICK_RANGES.map(q => (
                <Button key={q.key} type="button" variant="outline" size="sm" onClick={() => applyQuick(q.key)}>{q.label}</Button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1.5 block">Başlangıç <span className="text-red-500">*</span></Label>
              <Input type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
            </div>
            <div>
              <Label className="text-xs mb-1.5 block">Bitiş <span className="text-red-500">*</span></Label>
              <Input type="date" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40">
            <div>
              <Label className="text-sm font-medium">Diğer şubelerle kıyas göster</Label>
              <p className="text-xs text-muted-foreground mt-0.5">Şube bu hedefte diğer şubelerle karşılaştırma görebilir</p>
            </div>
            <Switch checked={form.allow_comparison} onCheckedChange={(v) => set('allow_comparison', v)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>İptal</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Kaydediliyor...' : 'Kaydet'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}