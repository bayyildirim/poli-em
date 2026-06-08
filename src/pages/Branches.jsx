import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, GitBranch, Pencil, Trash2, FolderOpen, X, Eye, Hand } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';

export default function Branches() {
  const [branches, setBranches] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', code: '', folder_paths: [] });
  const formRef = React.useRef(form);
  formRef.current = form;
  const [newFolderPath, setNewFolderPath] = useState('');

  const loadData = async (attempt = 0) => {
    if (attempt === 0) setLoading(true);

    try {
      const [b, r] = await Promise.all([
        base44.entities.Branch.list(),
        base44.entities.PolicyRecord.list('-created_date', 500),
      ]);
      setBranches(b);
      setRecords(r);
      setLoading(false);
    } catch (error) {
      if (error?.status === 429 && attempt < 2) {
        await wait(1200 * (attempt + 1));
        return loadData(attempt + 1);
      }

      toast.error(error?.status === 429 ? 'Çok fazla istek var, lütfen tekrar deneyin' : 'Veriler yüklenemedi');
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const openModal = (branch = null) => {
    setEditing(branch);
    setForm(branch ? { name: branch.name, code: branch.code || '', folder_paths: branch.folder_paths || [], is_active: branch.is_active !== false, extra_quota_percent: branch.extra_quota_percent ?? '', processing_mode: branch.processing_mode || 'watcher' } : { name: '', code: '', folder_paths: [], is_active: true, extra_quota_percent: '', processing_mode: 'watcher' });
    setNewFolderPath('');
    setShowModal(true);
  };

  const toggleActive = async (branch) => {
    try {
      await base44.entities.Branch.update(branch.id, { is_active: !branch.is_active });
      toast.success(branch.is_active ? 'Şube deaktif edildi' : 'Şube aktif edildi');
      loadData();
    } catch (error) {
      toast.error('Hata: ' + error.message);
    }
  };

  const toggleMode = async (branch) => {
    const newMode = (branch.processing_mode || 'watcher') === 'watcher' ? 'manual' : 'watcher';
    try {
      await base44.entities.Branch.update(branch.id, { processing_mode: newMode });
      toast.success(newMode === 'watcher' ? 'Watcher (otomatik) moduna geçildi' : 'Manuel moda geçildi');
      loadData();
    } catch (error) {
      toast.error('Hata: ' + error.message);
    }
  };

  const save = async () => {
    const currentForm = formRef.current;
    if (!currentForm.name) return toast.error('Şube adı gerekli');
    
    let finalPaths = [...(currentForm.folder_paths || [])];
    const pendingPath = newFolderPath.trim();
    if (pendingPath && !finalPaths.includes(pendingPath)) {
      finalPaths.push(pendingPath);
    }

    const extraQuotaRaw = String(currentForm.extra_quota_percent ?? '').replace(',', '.').trim();
    const extraQuotaParsed = extraQuotaRaw === '' ? null : parseFloat(extraQuotaRaw);
    const payload = {
      name: currentForm.name,
      code: currentForm.code || '',
      folder_paths: finalPaths,
      is_active: currentForm.is_active !== false,
      processing_mode: currentForm.processing_mode || 'watcher',
      extra_quota_percent: (extraQuotaParsed != null && !isNaN(extraQuotaParsed)) ? extraQuotaParsed : null,
    };
    if (editing) {
      await base44.entities.Branch.update(editing.id, payload);
      toast.success('Şube güncellendi');
    } else {
      await base44.entities.Branch.create(payload);
      toast.success('Şube eklendi');
    }
    setShowModal(false);
    loadData();
  };

  const deleteBranch = async (id) => {
    if (!confirm('Şubeyi silmek istediğinize emin misiniz?')) return;
    await base44.entities.Branch.delete(id);
    toast.success('Şube silindi');
    loadData();
  };

  const handleAddFolder = () => {
    const trimmed = newFolderPath.trim();
    if (trimmed && !(form.folder_paths || []).includes(trimmed)) {
      setForm(f => ({ ...f, folder_paths: [...(f.folder_paths || []), trimmed] }));
      setNewFolderPath('');
    }
  };

  const handleRemoveFolder = (index) => {
    setForm(f => ({ ...f, folder_paths: f.folder_paths.filter((_, i) => i !== index) }));
  };

  const handleEditFolder = (index) => {
    const currentPending = newFolderPath.trim();
    
    setForm(f => {
      let updatedPaths = f.folder_paths.filter((_, i) => i !== index);
      // Eğer halihazırda kutuda düzenlenmekte olan başka bir yol varsa, kaybolmasın diye listeye geri ekle
      if (currentPending && !updatedPaths.includes(currentPending)) {
        updatedPaths.push(currentPending);
      }
      return { ...f, folder_paths: updatedPaths };
    });
    
    setNewFolderPath(form.folder_paths[index]);
  };

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-3 md:p-6 space-y-4 md:space-y-6 max-w-4xl mx-auto">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg md:text-2xl font-bold">Şubeler</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5 md:mt-1">Şube yönetimi ve klasör yapılandırması</p>
        </div>
        <Button size="sm" onClick={() => openModal()}>
          <Plus className="w-4 h-4 mr-1 md:mr-2" /> <span className="hidden sm:inline">Şube Ekle</span><span className="sm:hidden">Ekle</span>
        </Button>
      </div>

      {branches.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <GitBranch className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Henüz şube eklenmemiş</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {branches.map(b => {
            const branchRecords = records.filter(r => r.branch_id === b.id);
            const completed = branchRecords.filter(r => r.extraction_status === 'completed').length;
            const pending = branchRecords.filter(r => ['pending', 'processing'].includes(r.extraction_status)).length;
            const failed = branchRecords.filter(r => r.extraction_status === 'failed').length;
            return (
              <Card key={b.id} className="border-0 shadow-sm">
                <CardContent className="p-3 md:p-5">
                  <div className="flex items-start justify-between mb-3 md:mb-4 gap-2">
                    <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
                      <div className={`w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center shrink-0 ${b.is_active !== false ? 'bg-primary/10' : 'bg-muted/50'}`}>
                        <GitBranch className={`w-4 h-4 md:w-5 md:h-5 ${b.is_active !== false ? 'text-primary' : 'text-muted-foreground'}`} />
                      </div>
                      <div className="min-w-0">
                        <p className={`font-semibold text-sm md:text-base truncate ${b.is_active === false ? 'text-muted-foreground line-through' : ''}`}>{b.name}</p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {b.code && <p className="text-[10px] md:text-xs text-muted-foreground">{b.code}</p>}
                          {typeof b.extra_quota_percent === 'number' && b.extra_quota_percent !== 0 && (
                            <Badge className="bg-purple-100 text-purple-700 border-purple-200 text-[9px] md:text-[10px] px-1 md:px-1.5 py-0 h-4">
                              +%{b.extra_quota_percent}
                            </Badge>
                          )}
                          {(() => {
                            const isWatcher = (b.processing_mode || 'watcher') === 'watcher';
                            const ModeIcon = isWatcher ? Eye : Hand;
                            return (
                              <button
                                onClick={() => toggleMode(b)}
                                title={isWatcher ? 'Otomatik klasör izleme — Manuele çevirmek için tıklayın' : 'Elle yükleme — Watcher\'a çevirmek için tıklayın'}
                                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] md:text-[10px] font-semibold border transition-colors ${isWatcher ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'}`}
                              >
                                <ModeIcon className="w-3 h-3" />
                                {isWatcher ? 'Watcher' : 'Manuel'}
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 md:gap-3 shrink-0">
                      <Switch 
                        checked={b.is_active !== false} 
                        onCheckedChange={() => toggleActive(b)}
                      />
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openModal(b)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500" onClick={() => deleteBranch(b.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  {b.folder_paths && b.folder_paths.length > 0 && (
                    <div className="mb-3 space-y-1">
                      {b.folder_paths.map((path, idx) => (
                        <div key={idx} className="flex items-center gap-2 p-2 bg-muted/40 rounded-lg">
                          <FolderOpen className="w-4 h-4 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground font-mono truncate">{path}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="p-2 bg-muted/30 rounded-lg">
                      <p className="text-lg font-bold">{branchRecords.length}</p>
                      <p className="text-xs text-muted-foreground">Toplam</p>
                    </div>
                    <div className="p-2 bg-green-50 rounded-lg">
                      <p className="text-lg font-bold text-green-600">{completed}</p>
                      <p className="text-xs text-green-600/70">Tamam</p>
                    </div>
                    <div className="p-2 bg-amber-50 rounded-lg">
                      <p className="text-lg font-bold text-amber-500">{pending}</p>
                      <p className="text-xs text-amber-500/70">Bekliyor</p>
                    </div>
                    <div className="p-2 bg-red-50 rounded-lg">
                      <p className="text-lg font-bold text-red-500">{failed}</p>
                      <p className="text-xs text-red-500/70">Hata</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Şube Düzenle' : 'Yeni Şube'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Şube Adı *</Label>
              <Input className="mt-1" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="İstanbul Şubesi" />
            </div>
            <div>
              <Label>Kısa Kod</Label>
              <Input className="mt-1" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="IST" />
            </div>
            <div>
              <Label>Ek Kota (%)</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-1">Bu şubedeki tüm şirket kotalarına eklenir. Örn: <span className="font-mono bg-muted px-1 rounded">5</span> yazarsanız, bir şirketin %30 kotası bu şubede %35 olur.</p>
              <Input
                className="mt-1 max-w-[160px]"
                type="text"
                inputMode="decimal"
                value={form.extra_quota_percent ?? ''}
                onChange={e => setForm(f => ({ ...f, extra_quota_percent: e.target.value.replace(/[^0-9.,]/g, '') }))}
                placeholder="0"
              />
            </div>
            <div>
              <Label>İşleme Modu</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-1.5">Poliçeler nasıl alınsın?</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { val: 'watcher', icon: Eye, title: 'Watcher (Otomatik)', desc: 'Klasör izlenir, dosyalar otomatik işlenir' },
                  { val: 'manual', icon: Hand, title: 'Manuel', desc: 'Sadece elle yüklenir, izlenmez' },
                ].map(opt => {
                  const Icon = opt.icon;
                  const selected = (form.processing_mode || 'watcher') === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, processing_mode: opt.val }))}
                      className={`flex flex-col items-start gap-1 p-2.5 rounded-lg border text-left transition-colors ${selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-input hover:bg-muted/50'}`}
                    >
                      <span className="flex items-center gap-1.5 font-semibold text-sm">
                        <Icon className={`w-4 h-4 ${selected ? 'text-primary' : 'text-muted-foreground'}`} />
                        {opt.title}
                      </span>
                      <span className="text-[11px] text-muted-foreground leading-tight">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className={(form.processing_mode || 'watcher') === 'manual' ? 'opacity-50 pointer-events-none' : ''}>
              <Label>Klasör Yolları {(form.processing_mode || 'watcher') === 'manual' && <span className="text-[11px] font-normal text-muted-foreground">(Manuel modda kullanılmaz)</span>}</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-1">Tam yolu elle yazın, örn: <span className="font-mono bg-muted px-1 rounded">C:\Policeler\Balkan\Mart2026</span></p>
              <p className="text-[11px] text-amber-700 bg-amber-50 p-1.5 rounded border border-amber-200 mb-2">
                💡 Yandex Disk gibi farklı PC'lerde kullanıcı adına göre değişen yollar için <span className="font-mono font-bold">C:\Users\Ayse</span> kısmını silip yerine <span className="font-mono font-bold">~\</span> yazın. 
                <br/>Örn: <span className="font-mono bg-amber-100 px-1 rounded">~\Yandex.Disk\Poliçeler</span>
              </p>
              <div className="space-y-2 mt-1">
                <div className="flex gap-2">
                  <Input 
                    value={newFolderPath} 
                    onChange={e => setNewFolderPath(e.target.value)}
                    onKeyPress={e => e.key === 'Enter' && handleAddFolder()}
                    placeholder="C:\Policeler\Istanbul" 
                  />
                  <Button type="button" variant="outline" onMouseDown={(e) => { e.preventDefault(); handleAddFolder(); }} className="whitespace-nowrap">
                     Ekle
                   </Button>
                </div>
                {form.folder_paths && form.folder_paths.length > 0 && (
                  <div className="space-y-1">
                    {form.folder_paths.map((path, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 bg-muted rounded text-sm group">
                        <span className="truncate font-mono text-xs pr-2" title={path}>{path}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => handleEditFolder(idx)}
                            title="Düzenle"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-red-500/70 hover:text-red-500"
                            onClick={() => handleRemoveFolder(idx)}
                            title="Sil"
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowModal(false)}>İptal</Button>
            <Button onClick={save}>Kaydet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}