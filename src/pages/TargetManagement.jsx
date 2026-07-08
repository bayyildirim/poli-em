import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Target as TargetIcon, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import TargetGroupCard from '@/components/targets/TargetGroupCard';
import TargetFormDialog from '@/components/targets/TargetFormDialog';
import BranchPerformanceTab from '@/components/targets/BranchPerformanceTab';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export default function TargetManagement() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [groupEdit, setGroupEdit] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingGroup, setDeletingGroup] = useState(null);
  const [branchFilter, setBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [view, setView] = useState('targets');

  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); }, []);

  const { data: targets = [], isLoading: loadingTargets } = useQuery({
    queryKey: ['branchTargets'],
    queryFn: () => base44.entities.BranchTarget.list('-created_date', 500),
  });
  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
  const { data: records = [], isLoading: loadingRecords } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });

  // Ana tür listesi sistemdeki gerçek poliçe türü adlarından (TRAFİK, KASKO, DASK...) türetilir
  const mainCategories = useMemo(() => {
    const set = new Set();
    records.forEach(r => { if (r.policy_type_name) set.add(r.policy_type_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [records]);

  const filteredTargets = useMemo(() => {
    if (branchFilter === 'all') return targets;
    return targets.filter(t => t.branch_id === branchFilter);
  }, [targets, branchFilter]);

  // Aynı tanıma (başlık + şirket + tür + ürün kodu + teminat + tarih) sahip hedefleri tek kart altında topla
  const groupedTargets = useMemo(() => {
    const map = new Map();
    filteredTargets.forEach(t => {
      const key = [
        t.title || '', t.company_id || '', t.main_category || '',
        t.product_code || '', t.coverage_type || '', t.start_date || '', t.end_date || '',
      ].join('||');
      if (!map.has(key)) {
        const autoTitle = [t.company_name, t.main_category, t.product_code]
          .filter(Boolean).join(' · ') || 'Genel Hedef';
        map.set(key, {
          key,
          title: t.title || autoTitle,
          company_name: t.company_name,
          main_category: t.main_category,
          product_code: t.product_code,
          start_date: t.start_date,
          end_date: t.end_date,
          targets: [],
        });
      }
      map.get(key).targets.push(t);
    });
    const groups = Array.from(map.values());
    groups.forEach(g => g.targets.sort((a, b) => String(a.branch_name || '').localeCompare(String(b.branch_name || ''), 'tr')));
    // Kalan güne göre sırala: aktif hedefler (en az kalan en başta), süresi dolanlar/tarihsizler en sonda
    const FAR = Number.MAX_SAFE_INTEGER;
    const now = Date.now();
    const sortVal = (d) => {
      if (!d) return FAR;
      const end = new Date(d + 'T23:59:59').getTime();
      // Süresi dolmuşsa en sona (FAR'a yakın ama yine kendi içinde tarihe göre)
      return end < now ? FAR - (FAR - end) / 1e6 : end;
    };
    groups.sort((a, b) => sortVal(a.end_date) - sortVal(b.end_date));
    if (statusFilter === 'all') return groups;
    const nowTs = Date.now();
    const isExpired = (d) => d && new Date(d + 'T23:59:59').getTime() < nowTs;
    return groups.filter(g => statusFilter === 'expired' ? isExpired(g.end_date) : !isExpired(g.end_date));
  }, [filteredTargets, statusFilter]);

  const handleSave = async (payload, id) => {
    try {
      if (id) await base44.entities.BranchTarget.update(id, payload);
      else await base44.entities.BranchTarget.create(payload);
      toast.success(id ? 'Hedef güncellendi' : 'Hedef oluşturuldu');
      queryClient.invalidateQueries({ queryKey: ['branchTargets'] });
    } catch (e) {
      toast.error('Kaydedilemedi: ' + e.message);
    }
  };

  const handleDeleteTarget = async (id) => {
    try {
      await base44.entities.BranchTarget.delete(id);
      queryClient.invalidateQueries({ queryKey: ['branchTargets'] });
    } catch (e) {
      toast.error('Silinemedi: ' + e.message);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    await base44.entities.BranchTarget.delete(deleting.id);
    toast.success('Hedef silindi');
    setDeleting(null);
    queryClient.invalidateQueries({ queryKey: ['branchTargets'] });
  };

  const confirmDeleteGroup = async () => {
    if (!deletingGroup) return;
    for (const t of deletingGroup.targets) {
      await base44.entities.BranchTarget.delete(t.id);
    }
    toast.success('Hedef grubu silindi');
    setDeletingGroup(null);
    queryClient.invalidateQueries({ queryKey: ['branchTargets'] });
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 order-1">
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şubeler</SelectItem>
              {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button className="gap-2" onClick={() => { setEditing(null); setDialogOpen(true); }}>
            <Plus className="w-4 h-4" /> Yeni Hedef
          </Button>
          <div className="inline-flex rounded-md border border-border overflow-hidden">
            {[
              { key: 'targets', label: 'Hedefler' },
              { key: 'branches', label: 'Şube Performansı' },
            ].map(opt => (
              <button
                key={opt.key}
                onClick={() => setView(opt.key)}
                className={`px-3 py-1.5 text-sm font-medium transition-colors ${view === opt.key ? 'bg-primary text-primary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/50'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {view === 'targets' && (
            <div className="inline-flex rounded-md border border-border overflow-hidden">
              {[
                { key: 'active', label: 'Aktif Olanlar' },
                { key: 'expired', label: 'Süresi Dolanlar' },
                { key: 'all', label: 'Hepsi' },
              ].map(opt => (
                <button
                  key={opt.key}
                  onClick={() => setStatusFilter(opt.key)}
                  className={`px-3 py-1.5 text-sm font-medium transition-colors ${statusFilter === opt.key ? 'bg-primary text-primary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/50'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="order-2 ml-auto text-right">
          <h1 className="text-2xl font-bold tracking-tight flex items-center justify-end gap-2">
            <TargetIcon className="w-6 h-6 text-primary" /> Destek Yönetimi
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Şubelere adet veya prim hedefleri tanımlayın ve takip edin</p>
        </div>
        <div className="hidden">
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şubeler</SelectItem>
              {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button className="gap-2" onClick={() => { setEditing(null); setDialogOpen(true); }}>
            <Plus className="w-4 h-4" /> Yeni Hedef
          </Button>
        </div>
      </div>

      {(loadingTargets || loadingRecords) ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
      ) : view === 'branches' ? (
        <BranchPerformanceTab targets={filteredTargets} records={records} />
      ) : groupedTargets.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <TargetIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>{statusFilter === 'expired' ? 'Süresi dolan hedef yok' : statusFilter === 'active' ? 'Aktif hedef yok' : 'Henüz hedef tanımlanmadı'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {groupedTargets.map(g => (
            <TargetGroupCard
              key={g.key}
              group={g}
              records={records}
              isAdmin
              onEdit={(tg) => { setGroupEdit(false); setEditing(tg); setDialogOpen(true); }}
              onEditGroup={() => { setGroupEdit(true); setEditing(g.targets[0]); setDialogOpen(true); }}
              onDelete={(tg) => setDeleting(tg)}
              onDeleteGroup={() => setDeletingGroup(g)}
            />
          ))}
        </div>
      )}

      <TargetFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSave={handleSave}
        onDeleteTarget={handleDeleteTarget}
        branches={branches}
        companies={companies}
        mainCategories={mainCategories}
        editing={editing}
        isGroupEdit={groupEdit}
        allTargets={targets}
        currentUserEmail={user?.email}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hedefi sil?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.title || deleting?.branch_name}" hedefi kalıcı olarak silinecek.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive hover:bg-destructive/90">Sil</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletingGroup} onOpenChange={(o) => !o && setDeletingGroup(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hedef grubunu sil?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deletingGroup?.title}" hedefine ait {deletingGroup?.targets?.length} şube hedefi kalıcı olarak silinecek.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteGroup} className="bg-destructive hover:bg-destructive/90">Sil</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}