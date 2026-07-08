import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { QUICK_RANGES, getQuickRange } from '@/lib/targetUtils';
import { toast } from 'sonner';

const emptyForm = {
  branch_ids: [], title: '', company_id: '', main_category: '', product_code: '',
  coverage_type: '', target_count: '', target_premium: '', start_date: '', end_date: '',
  allow_comparison: false, is_active: true,
};

// Sağlık türü mü? (teminat tipi filtresi sadece sağlıkta gösterilir)
const isHealthCategory = (cat = '') => {
  const c = String(cat).toLocaleLowerCase('tr-TR');
  return c.includes('sağlık') || c.includes('saglik') || c.includes('tss');
};

export default function TargetFormDialog({ open, onClose, onSave, onDeleteTarget, branches, companies, mainCategories, editing, isGroupEdit = false, allTargets = [], currentUserEmail }) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [applyToGroup, setApplyToGroup] = useState(false);

  // Düzenlenen hedefle aynı tanıma (şirket + ana tür + ürün kodu + tarih) sahip diğer şube hedefleri
  const siblingTargets = React.useMemo(() => {
    if (!editing) return [];
    return (allTargets || []).filter(t =>
      t.id !== editing.id &&
      (t.title || '') === (editing.title || '') &&
      (t.company_id || '') === (editing.company_id || '') &&
      (t.main_category || '') === (editing.main_category || '') &&
      (t.product_code || '') === (editing.product_code || '') &&
      (t.coverage_type || '') === (editing.coverage_type || '') &&
      t.start_date === editing.start_date &&
      t.end_date === editing.end_date
    );
  }, [editing, allTargets]);

  useEffect(() => {
    if (editing) {
      // Grup düzenlemesinde aynı tanımdaki tüm şubeleri seçili getir
      const groupBranchIds = isGroupEdit
        ? [editing.branch_id, ...siblingTargets.map(s => s.branch_id)].filter(Boolean)
        : (editing.branch_id ? [editing.branch_id] : []);
      setForm({
        ...emptyForm,
        ...editing,
        branch_ids: groupBranchIds,
        target_count: editing.target_count || '',
        target_premium: editing.target_premium || '',
      });
      setApplyToGroup(isGroupEdit);
    } else {
      setForm(emptyForm);
      setApplyToGroup(false);
    }
  }, [editing, open, isGroupEdit]);

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  // Sadece "ŞUBE" geçen veya "TSY" ile başlayan şubeler
  const eligibleBranches = (branches || []).filter(b => {
    const n = (b.name || '').toLocaleUpperCase('tr-TR');
    if (n.includes('EĞİTİM')) return false;
    return n.includes('ŞUBE') || n.startsWith('TSY');
  });

  const allSelected = eligibleBranches.length > 0 && form.branch_ids.length === eligibleBranches.length;

  const toggleBranch = (id) => {
    setForm(prev => ({
      ...prev,
      branch_ids: prev.branch_ids.includes(id)
        ? prev.branch_ids.filter(x => x !== id)
        : [...prev.branch_ids, id],
    }));
  };

  const toggleAll = () => {
    setForm(prev => ({
      ...prev,
      branch_ids: allSelected ? [] : eligibleBranches.map(b => b.id),
    }));
  };

  const applyQuick = (key) => {
    const r = getQuickRange(key);
    if (r) setForm(prev => ({ ...prev, start_date: r.start, end_date: r.end }));
  };

  const handleSave = async () => {
    if (!form.branch_ids.length) return toast.error('En az bir şube seçin');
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
      coverage_type: isHealthCategory(form.main_category) ? (form.coverage_type || '') : '',
      target_count: form.target_count ? Number(form.target_count) : 0,
      target_premium: form.target_premium ? Number(form.target_premium) : 0,
      start_date: form.start_date,
      end_date: form.end_date,
      allow_comparison: !!form.allow_comparison,
      is_active: form.is_active !== false,
      created_by_email: editing?.created_by_email || currentUserEmail,
    };

    if (editing && isGroupEdit) {
      // Grup düzenleme: seçili her şube için güncelle veya oluştur
      const groupTargets = [editing, ...siblingTargets];
      const byBranch = new Map(groupTargets.map(t => [t.branch_id, t]));
      for (const bid of form.branch_ids) {
        const existing = byBranch.get(bid);
        const branch = (branches || []).find(b => b.id === bid);
        await onSave(
          { ...common, branch_id: bid, branch_name: existing?.branch_name || branch?.name || '' },
          existing?.id
        );
      }
      // Seçimden çıkarılan şubelerin mevcut hedeflerini sil
      if (onDeleteTarget) {
        for (const t of groupTargets) {
          if (t.id && !form.branch_ids.includes(t.branch_id)) {
            await onDeleteTarget(t.id);
          }
        }
      }
    } else if (editing) {
      // Tek hedef düzenleme: mevcut hedefi güncelle (şube değişmez)
      await onSave({ ...common, branch_id: editing.branch_id, branch_name: editing.branch_name || '' }, editing.id);
      // Toplu düzenleme: aynı tanımdaki diğer şube hedeflerini de güncelle
      if (applyToGroup && siblingTargets.length > 0) {
        for (const sib of siblingTargets) {
          await onSave({ ...common, branch_id: sib.branch_id, branch_name: sib.branch_name || '' }, sib.id);
        }
      }
    } else {
      // Yeni: seçilen her şube için ayrı hedef oluştur
      const targetBranches = (branches || []).filter(b => form.branch_ids.includes(b.id));
      for (const branch of targetBranches) {
        await onSave({ ...common, branch_id: branch.id, branch_name: branch.name || '' });
      }
    }
    setSaving(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? (isGroupEdit ? 'Hedef Grubunu Düzenle' : 'Hedefi Düzenle') : 'Yeni Hedef'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs mb-1.5 block">
              Şube <span className="text-red-500">*</span>
              {form.branch_ids.length > 0 && <span className="ml-1 text-muted-foreground font-normal">({form.branch_ids.length} seçili)</span>}
            </Label>
            <div className="border rounded-md max-h-44 overflow-y-auto divide-y">
              {(!editing || isGroupEdit) && (
                <div
                  onClick={toggleAll}
                  className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-muted/50 font-medium"
                >
                  <Checkbox checked={allSelected} className="pointer-events-none" />
                  <span>Tümü (Şube + TSY)</span>
                </div>
              )}
              {(editing && !isGroupEdit
                ? (branches || []).filter(b => b.id === editing.branch_id)
                : eligibleBranches
              ).map(b => {
                const locked = editing && !isGroupEdit;
                return (
                  <div
                    key={b.id}
                    onClick={() => !locked && toggleBranch(b.id)}
                    className={`flex items-center gap-2 px-3 py-2 ${locked ? 'bg-muted/40' : 'cursor-pointer hover:bg-muted/50'}`}
                  >
                    <Checkbox checked={form.branch_ids.includes(b.id)} className="pointer-events-none" />
                    <span>{b.name}</span>
                  </div>
                );
              })}
            </div>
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
                  {[...companies].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'tr')).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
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

          {isHealthCategory(form.main_category) && (
            <div>
              <Label className="text-xs mb-1.5 block">Teminat Tipi (sağlık)</Label>
              <Select value={form.coverage_type || 'all'} onValueChange={(v) => set('coverage_type', v === 'all' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Tümü" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tümü (ayrım yok)</SelectItem>
                  <SelectItem value="yatarak">Sadece Yatarak</SelectItem>
                  <SelectItem value="yatarak_ayakta">Yatarak + Ayakta</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground mt-1">Poliçe açıklamasındaki "yatarak"/"ayakta" ifadelerine göre eşleşir.</p>
            </div>
          )}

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

          {editing && !isGroupEdit && siblingTargets.length > 0 && (
            <div className="flex items-center justify-between p-3 rounded-lg bg-primary/10 border border-primary/20">
              <div>
                <Label className="text-sm font-medium">Tüm şubelere uygula</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Aynı tanımdaki {siblingTargets.length + 1} şube hedefini birlikte güncelle</p>
              </div>
              <Switch checked={applyToGroup} onCheckedChange={setApplyToGroup} />
            </div>
          )}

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