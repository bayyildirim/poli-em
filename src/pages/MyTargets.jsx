import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { Target as TargetIcon, Loader2 } from 'lucide-react';
import TargetProgressCard from '@/components/targets/TargetProgressCard';
import TargetGroupCard from '@/components/targets/TargetGroupCard';
import TargetComparisonTable from '@/components/targets/TargetComparisonTable';

export default function MyTargets() {
  const [user, setUser] = useState(null);
  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); }, []);

  const isAdmin = user?.role === 'admin';
  const userBranchId = user?.branch_id || user?.data?.branch_id;
  const extraBranchIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
  const myBranchIds = [userBranchId, ...extraBranchIds].filter(Boolean);

  const { data: allTargets = [], isLoading: loadingTargets } = useQuery({
    queryKey: ['branchTargets'],
    queryFn: () => base44.entities.BranchTarget.list('-created_date', 500),
  });
  const { data: records = [], isLoading: loadingRecords } = useQuery({
    queryKey: ['policyRecords'],
    queryFn: () => loadAllPolicyRecords(),
  });

  // Admin tüm hedefleri görür; şube yalnızca kendi şube(ler)inin aktif hedeflerini
  const myTargets = useMemo(() => {
    const active = allTargets.filter(t => t.is_active !== false);
    if (isAdmin) return active;
    return active.filter(t => myBranchIds.includes(t.branch_id));
  }, [allTargets, isAdmin, myBranchIds]);

  // Birden fazla şubesi olan (alt şubeli) kullanıcılar admin gibi toplu (gruplu) görsün
  const isMultiBranch = myBranchIds.length > 1;

  // Aynı tanıma sahip hedefleri tek kart altında topla (admin TargetManagement ile aynı mantık)
  const groupedTargets = useMemo(() => {
    const map = new Map();
    myTargets.forEach(t => {
      const key = [
        t.title || '', t.company_id || '', t.main_category || '',
        t.product_code || '', t.coverage_type || '', t.start_date || '', t.end_date || '',
      ].join('||');
      if (!map.has(key)) {
        map.set(key, {
          key,
          title: t.title || t.branch_name,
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
    return groups;
  }, [myTargets]);

  const loading = loadingTargets || loadingRecords || !user;

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <TargetIcon className="w-6 h-6 text-primary" /> Hedeflerim
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Şubenizin hedefleri ve gerçekleşme durumu</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
      ) : myTargets.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <TargetIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Şubenize henüz hedef tanımlanmadı</p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {isMultiBranch
              ? groupedTargets.map(g => (
                  <TargetGroupCard key={g.key} group={g} records={records} isAdmin={false} />
                ))
              : myTargets.map(t => (
                  <TargetProgressCard key={t.id} target={t} records={records} isAdmin={false} />
                ))}
          </div>

          {/* Kıyas açık olan hedefler için karşılaştırma tabloları */}
          {myTargets.filter(t => t.allow_comparison).map(t => (
            <TargetComparisonTable key={'cmp-' + t.id} target={t} allTargets={allTargets} records={records} />
          ))}
        </div>
      )}
    </div>
  );
}