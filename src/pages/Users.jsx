import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { UserPlus, ShieldCheck, Eye, Wrench, Pencil, Trash2, Clock, Check, X } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const ROLE_CONFIG = {
  admin: { label: 'Admin', icon: ShieldCheck, color: 'bg-purple-100 text-purple-700' },
  user: { label: 'Kullanıcı', icon: Eye, color: 'bg-green-100 text-green-700' },
  operator: { label: 'Operatör', icon: Wrench, color: 'bg-blue-100 text-blue-700' },
  viewer: { label: 'Okuyucu', icon: Eye, color: 'bg-gray-100 text-gray-600' },
};

const DEFAULT_ROLE = ROLE_CONFIG.viewer;

export default function Users() {
  const [users, setUsers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('viewer');
  const [editForm, setEditForm] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [invitations, setInvitations] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [emailChanging, setEmailChanging] = useState(false);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await base44.entities.User.delete(deleteTarget.id);
      toast.success(deleteTarget.full_name || deleteTarget.email + ' silindi');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error('Silme başarısız: ' + (err?.message || 'Hata'));
    } finally {
      setDeleting(false);
    }
  };

  const loadData = async () => {
    const [u, b, inv] = await Promise.all([
      base44.entities.User.list(),
      base44.entities.Branch.list(),
      base44.entities.Invitation.filter({ status: 'pending' }, '-created_date'),
    ]);
    // Mark invitations as accepted if user exists
    const emails = new Set(u.map(x => x.email?.toLowerCase()));
    const toAccept = inv.filter(i => emails.has(i.email?.toLowerCase()));
    for (const i of toAccept) {
      await base44.entities.Invitation.update(i.id, { status: 'accepted' });
    }
    setUsers(u);
    setBranches(b);
    setInvitations(inv.filter(i => !emails.has(i.email?.toLowerCase())));
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const [inviting, setInviting] = useState(false);

  const handleInvite = async () => {
    if (!inviteEmail) return toast.error('E-posta gerekli');
    setInviting(true);
    try {
      // inviteUser only accepts "user" or "admin" — send as matching base role, then update custom role after
      const baseRole = inviteRole === 'admin' ? 'admin' : 'user';
      await base44.users.inviteUser(inviteEmail.trim(), baseRole);
      // If custom role differs from base role, find the user and update their role
      if (inviteRole !== baseRole) {
        // Wait briefly for user to be created, then update
        setTimeout(async () => {
          try {
            const allUsers = await base44.entities.User.list();
            const newUser = allUsers.find(u => u.email === inviteEmail.trim().toLowerCase() || u.email === inviteEmail.trim());
            if (newUser) {
              await base44.entities.User.update(newUser.id, { role: inviteRole });
            }
          } catch {}
          loadData();
        }, 1500);
      }
      // Save invitation record
      await base44.entities.Invitation.create({
        email: inviteEmail.trim(),
        role: inviteRole,
        status: 'pending',
        invited_by: (await base44.auth.me())?.email || '',
      });
      toast.success('Davet gönderildi: ' + inviteEmail.trim());
      setShowInvite(false);
      setInviteEmail('');
      setInviteRole('viewer');
      loadData();
    } catch (err) {
      console.error('Davet hatası:', err);
      toast.error('Davet gönderilemedi: ' + (err?.response?.data?.message || err?.message || 'Bilinmeyen hata'));
    } finally {
      setInviting(false);
    }
  };

  const openEdit = (user) => {
    setEditingUser(user);
    setEditForm({
      email: user.email || '',
      role: user.role || 'viewer',
      branch_id: user.branch_id || '',
      branch_name: user.branch_name || '',
      extra_branch_ids: Array.isArray(user.extra_branch_ids) ? user.extra_branch_ids : [],
      notes: user.notes || '',
    });
    setNewEmail('');
    setShowEdit(true);
  };

  const handleChangeEmail = async () => {
    const target = (newEmail || '').trim().toLowerCase();
    if (!target) return toast.error('Yeni e-posta gerekli');
    if (target === (editingUser.email || '').toLowerCase()) return toast.error('Yeni e-posta mevcut adresle aynı');
    setEmailChanging(true);
    try {
      // 1) Davet et (yeni adrese), 2) eski kullanıcıyı sil, 3) rol/şube ayarlarını yeni kullanıcıya taşı
      const role = editForm.role || editingUser.role || 'viewer';
      const baseRole = role === 'admin' ? 'admin' : 'user';
      await base44.users.inviteUser(target, baseRole);

      // Eski kullanıcıyı sil
      await base44.entities.User.delete(editingUser.id);

      // Davet kaydı oluştur
      await base44.entities.Invitation.create({
        email: target,
        role,
        status: 'pending',
        invited_by: (await base44.auth.me())?.email || '',
      });

      // Yeni kullanıcı kaydı oluştuysa rol/şube ayarlarını taşı
      setTimeout(async () => {
        try {
          const allUsers = await base44.entities.User.list();
          const created = allUsers.find(x => x.email?.toLowerCase() === target);
          if (created) {
            await base44.entities.User.update(created.id, {
              role,
              branch_id: editForm.branch_id || '',
              branch_name: branches.find(b => b.id === editForm.branch_id)?.name || '',
              extra_branch_ids: (editForm.extra_branch_ids || []).filter(id => id && id !== editForm.branch_id),
              extra_branch_names: (editForm.extra_branch_ids || []).filter(id => id && id !== editForm.branch_id).map(id => branches.find(b => b.id === id)?.name).filter(Boolean),
              notes: editForm.notes || '',
            });
          }
          loadData();
        } catch {}
      }, 1500);

      toast.success('Eski kullanıcı silindi, ' + target + ' adresine davet gönderildi');
      setShowEdit(false);
      loadData();
    } catch (err) {
      toast.error('İşlem başarısız: ' + (err?.response?.data?.message || err?.message || 'Hata'));
    } finally {
      setEmailChanging(false);
    }
  };

  const toggleExtraBranch = (branchId) => {
    setEditForm(f => {
      const current = Array.isArray(f.extra_branch_ids) ? f.extra_branch_ids : [];
      const next = current.includes(branchId)
        ? current.filter(id => id !== branchId)
        : [...current, branchId];
      return { ...f, extra_branch_ids: next };
    });
  };

  const saveEdit = async () => {
    const selectedBranch = branches.find(b => b.id === editForm.branch_id);
    const extraIds = (editForm.extra_branch_ids || []).filter(id => id && id !== editForm.branch_id);
    const extraNames = extraIds.map(id => branches.find(b => b.id === id)?.name).filter(Boolean);
    const { email, ...rest } = editForm;
    const updatePayload = {
      ...rest,
      branch_name: selectedBranch?.name || '',
      extra_branch_ids: extraIds,
      extra_branch_names: extraNames,
      notes: editForm.notes || '',
    };
    try {
      await base44.entities.User.update(editingUser.id, updatePayload);
      toast.success('Kullanıcı güncellendi');
      setShowEdit(false);
      loadData();
    } catch (err) {
      toast.error('Güncelleme başarısız: ' + (err?.response?.data?.message || err?.message || 'Hata'));
    }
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
          <h1 className="text-lg md:text-2xl font-bold">Kullanıcılar</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5 md:mt-1">Kullanıcı ve yetki yönetimi</p>
        </div>
        <Button size="sm" onClick={() => setShowInvite(true)}>
          <UserPlus className="w-4 h-4 mr-1 md:mr-2" /> <span className="hidden sm:inline">Kullanıcı Davet Et</span><span className="sm:hidden">Davet</span>
        </Button>
      </div>

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> Bekleyen Davetler ({invitations.length})
          </h2>
          {invitations.map(inv => {
            const role = ROLE_CONFIG[inv.role] || DEFAULT_ROLE;
            const RoleIcon = role.icon;
            return (
              <Card key={inv.id} className="border-0 shadow-sm bg-amber-50/50">
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{inv.email}</p>
                    <p className="text-xs text-muted-foreground">Davet: {new Date(inv.created_date).toLocaleDateString('tr-TR')}</p>
                  </div>
                  <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-xs font-medium ${role.color} shrink-0`}>
                    <RoleIcon className="w-3 h-3" />
                    {role.label}
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-destructive hover:text-destructive" onClick={async () => {
                    await base44.entities.Invitation.delete(inv.id);
                    toast.success('Davet silindi');
                    loadData();
                  }}>
                    <X className="w-4 h-4" />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Users */}
      <div className="space-y-2">
        {users.map(u => {
          const role = ROLE_CONFIG[u.role] || DEFAULT_ROLE;
          const RoleIcon = role.icon;
          return (
            <Card key={u.id} className="border-0 shadow-sm">
              <CardContent className="p-3 md:p-4 flex items-center gap-2 md:gap-4">
                <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <span className="font-semibold text-primary text-sm">
                    {u.full_name?.[0]?.toUpperCase() || u.email?.[0]?.toUpperCase() || '?'}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm md:text-base truncate">{u.full_name || 'İsimsiz'}</p>
                  <p className="text-xs md:text-sm text-muted-foreground truncate">{u.email}</p>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    {u.branch_name && (
                      <Badge variant="outline" className="text-[10px] md:text-xs">{u.branch_name}</Badge>
                    )}
                    {Array.isArray(u.extra_branch_names) && u.extra_branch_names.map(name => (
                      <Badge key={name} variant="outline" className="text-[10px] md:text-xs bg-blue-50 text-blue-700 border-blue-200">+ {name}</Badge>
                    ))}
                    <div className={`inline-flex items-center gap-1 px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-sm text-[10px] md:text-xs font-medium ${role.color}`}>
                      <RoleIcon className="w-3 h-3" />
                      {role.label}
                    </div>
                  </div>
                  {u.notes && <p className="text-[10px] md:text-xs text-muted-foreground/70 truncate mt-0.5 italic">{u.notes}</p>}
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => openEdit(u)}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-destructive hover:text-destructive" onClick={() => setDeleteTarget(u)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Invite Modal */}
      <Dialog open={showInvite} onOpenChange={setShowInvite}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kullanıcı Davet Et</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>E-posta Adresi</Label>
              <Input className="mt-1" type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="ornek@email.com" />
            </div>
            <div>
              <Label>Rol</Label>
              <Select value={inviteRole} onValueChange={setInviteRole}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="operator">Operatör</SelectItem>
                  <SelectItem value="viewer">Okuyucu</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInvite(false)}>İptal</Button>
            <Button onClick={handleInvite} disabled={inviting}>
              {inviting ? 'Gönderiliyor...' : 'Davet Gönder'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kullanıcıyı Sil</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{deleteTarget?.full_name || deleteTarget?.email}</strong> kullanıcısını silmek istediğinize emin misiniz? Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? 'Siliniyor...' : 'Sil'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Modal */}
      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kullanıcı Düzenle</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Mevcut E-posta</Label>
              <Input className="mt-1 bg-muted/50" type="email" value={editForm.email || ''} disabled readOnly />
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2">
              <Label className="text-amber-800">E-postayı Değiştir</Label>
              <p className="text-xs text-muted-foreground">E-posta doğrudan değiştirilemez. Yeni adres girip onayladığınızda eski kullanıcı silinir ve aynı rol/şube ayarlarıyla yeni adrese davet gönderilir.</p>
              <div className="flex gap-2">
                <Input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="yeni@email.com" />
                <Button variant="outline" onClick={handleChangeEmail} disabled={emailChanging} className="shrink-0">
                  {emailChanging ? 'İşleniyor...' : 'Değiştir'}
                </Button>
              </div>
            </div>
            <div>
              <Label>Rol</Label>
              <Select value={editForm.role || 'viewer'} onValueChange={v => setEditForm(f => ({ ...f, role: v }))}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="operator">Operatör</SelectItem>
                  <SelectItem value="viewer">Okuyucu</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Atandığı Şube (operatörler için)</Label>
              <Select value={editForm.branch_id || ''} onValueChange={v => setEditForm(f => ({ ...f, branch_id: v }))}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Şube seçin (opsiyonel)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={null}>Atanmamış</SelectItem>
                  {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Ek Şubeler (poliçe kesip görebileceği diğer şubeler)</Label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-2">Kullanıcı kendi şubesine ek olarak seçilen şubelere de poliçe yükleyebilir ve onları görebilir.</p>
              <div className="border rounded-lg p-2 max-h-44 overflow-y-auto space-y-1">
                {(() => {
                  const selectable = branches.filter(b => b.id !== editForm.branch_id);
                  const allChecked = selectable.length > 0 && selectable.every(b => (editForm.extra_branch_ids || []).includes(b.id));
                  return (
                    <label className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-pointer text-sm font-semibold border-b mb-1">
                      <input
                        type="checkbox"
                        className="w-4 h-4"
                        checked={allChecked}
                        onChange={() => setEditForm(f => ({ ...f, extra_branch_ids: allChecked ? [] : selectable.map(b => b.id) }))}
                      />
                      <span>Hepsi</span>
                    </label>
                  );
                })()}
                {branches.filter(b => b.id !== editForm.branch_id).map(b => {
                  const checked = (editForm.extra_branch_ids || []).includes(b.id);
                  return (
                    <label key={b.id} className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-pointer text-sm">
                      <input type="checkbox" className="w-4 h-4" checked={checked} onChange={() => toggleExtraBranch(b.id)} />
                      <span>{b.name}</span>
                    </label>
                  );
                })}
                {branches.filter(b => b.id !== editForm.branch_id).length === 0 && (
                  <p className="text-xs text-muted-foreground px-2 py-1">Seçilebilecek başka şube yok.</p>
                )}
              </div>
            </div>
            <div>
              <Label>Not</Label>
              <Input className="mt-1" value={editForm.notes || ''} onChange={e => setEditForm(f => ({ ...f, notes: e.target.value }))} placeholder="Kullanıcı hakkında not..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(false)}>İptal</Button>
            <Button onClick={saveEdit}>Kaydet</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}