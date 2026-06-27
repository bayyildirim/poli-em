import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Goal, Building2 } from 'lucide-react';
import { calcTargetProgress, getTargetStatus, formatPrimTRY } from '@/lib/targetUtils';
import DaysRemainingBadge from '@/components/targets/DaysRemainingBadge';

// Belli aralıklarla (varsayılan 60 dk) tekrar göster
const REMIND_INTERVAL_MS = 60 * 60 * 1000;

const badgeMap = {
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  amber: 'bg-primary/10 text-primary border border-primary/25',
  red: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
  slate: 'bg-muted text-muted-foreground border border-border',
};

// Şubenin toplam hedef gerçekleşme ortalamasına göre motive edici mesaj (TSY Sigorta vurgusuyla)
const motivationMap = [
  {
    min: 100,
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    text: '🎉 Muhteşem! Tüm hedeflerinizi tamamladınız. Bu başarı hem sizin hem de TSY Sigorta ailesi için çok değerli. Aynı azimle devam!',
  },
  {
    min: 75,
    cls: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30',
    text: '💪 Harikasınız! Hedeflerinizin büyük kısmını tamamladınız. Son bir gayretle zirveyi yakalayın — TSY Sigorta size güveniyor!',
  },
  {
    min: 50,
    cls: 'bg-primary/10 text-primary border-primary/25',
    text: '🚀 Yarı yolu geçtiniz! Bu tempoyu koruyun, hedefler artık çok yakın. Bu hedefler sizin ve TSY Sigorta için çok önemli!',
  },
  {
    min: 25,
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    text: '🌱 İyi bir başlangıç! İvmeyi artırma zamanı. Her yeni poliçe sizi hedeflere ve TSY Sigorta başarısına yaklaştırır.',
  },
  {
    min: 0,
    cls: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30',
    text: '🔥 Şimdi tam zamanı! Hedeflerinize ilk adımı atın. Bu hedefler sizin ve TSY Sigorta için çok önemli — birlikte başaracağız!',
  },
];

const getMotivation = (pct) => motivationMap.find(m => (pct || 0) >= m.min) || motivationMap[motivationMap.length - 1];

export default function TargetReminderDialog({ user }) {
  const [open, setOpen] = useState(false);

  // Şube adı "tsy" ile başlayan kullanıcılar için gösterilmez
  const branchName = user?.branch_name || user?.data?.branch_name || '';
  const isTsyUser = !!(
    user &&
    String(branchName).trim().toLocaleLowerCase('tr-TR').startsWith('tsy')
  );
  const isBranchUser = user && user.role !== 'admin' && !isTsyUser;
  const userBranchId = user?.branch_id || user?.data?.branch_id;
  const extraBranchIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
  const myBranchIds = useMemo(
    () => [userBranchId, ...extraBranchIds].filter(Boolean),
    [userBranchId, extraBranchIds]
  );

  const { data: allTargets = [] } = useQuery({
    queryKey: ['branchTargets'],
    queryFn: () => base44.entities.BranchTarget.list('-created_date', 500),
    enabled: !!isBranchUser,
  });
  const { data: records = [] } = useQuery({
    queryKey: ['policyRecords'],
    queryFn: () => loadAllPolicyRecords(),
    enabled: !!isBranchUser,
  });

  // Şubenin aktif ve süresi dolmamış hedefleri
  const myTargets = useMemo(() => {
    if (!isBranchUser) return [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return allTargets.filter(t =>
      t.is_active !== false &&
      myBranchIds.includes(t.branch_id) &&
      (!t.end_date || new Date(t.end_date + 'T23:59:59') >= today)
    );
  }, [allTargets, isBranchUser, myBranchIds]);

  // Açılışta ve belli aralıklarla göster
  useEffect(() => {
    if (!isBranchUser || myTargets.length === 0) return;
    setOpen(true);
    const interval = setInterval(() => setOpen(true), REMIND_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isBranchUser, myTargets.length]);

  if (!isBranchUser || myTargets.length === 0) return null;

  // En yakın bitiş tarihine sahip hedefe göre acil uyarı metni
  const soonest = myTargets.reduce((min, t) => {
    if (!t.end_date) return min;
    if (!min || new Date(t.end_date) < new Date(min)) return t.end_date;
    return min;
  }, null);
  const daysLeft = soonest
    ? Math.ceil((new Date(soonest + 'T00:00:00') - new Date(new Date().setHours(0, 0, 0, 0))) / 86400000)
    : null;

  // Şubenin tüm hedeflerinin ortalama gerçekleşme yüzdesi
  const overallAvgPct = myTargets.length
    ? myTargets.reduce((sum, t) => sum + Math.min(calcTargetProgress(t, records).overallPct || 0, 100), 0) / myTargets.length
    : 0;
  const motivation = getMotivation(overallAvgPct);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg p-0 overflow-hidden gap-0">
        {/* Tema gradientli dikkat çekici başlık */}
        <DialogHeader className="px-6 py-4" style={{ background: 'var(--theme-gradient)' }}>
          <DialogTitle className="flex items-center gap-2.5 text-white drop-shadow-sm">
            <span className="flex items-center justify-center w-9 h-9 rounded-full bg-white/20 backdrop-blur-sm ring-1 ring-white/30">
              <Goal className="w-5 h-5 text-white" />
            </span>
            <span className="text-lg font-bold tracking-tight">Şube Hedefleriniz</span>
          </DialogTitle>
        </DialogHeader>

        <div className="px-6 py-5 space-y-4">
          <div className={`relative overflow-hidden rounded-xl border-2 px-4 py-3 text-sm font-semibold leading-snug shadow-sm ${motivation.cls}`}>
            <span className="absolute left-0 top-0 bottom-0 w-1.5" style={{ background: 'var(--theme-gradient)' }} />
            <span className="pl-2 block animate-pulse">{motivation.text}</span>
          </div>

          {daysLeft != null && daysLeft <= 7 && (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 border-2 border-red-300 dark:border-red-500/40 px-4 py-3 text-sm font-bold text-red-700 dark:text-red-300 shadow-sm">
              <span className="text-lg leading-none animate-pulse">⚠️</span>
              <span>Dikkat! En yakın hedefinizin bitmesine {daysLeft <= 0 ? 'bugün son gün' : `${daysLeft} gün kaldı`}.</span>
            </div>
          )}

          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
          {myTargets.map(t => {
            const prog = calcTargetProgress(t, records);
            const status = getTargetStatus(prog.overallPct, t.end_date, prog.allComplete);
            return (
              <div key={t.id} className="relative overflow-hidden rounded-xl border-2 border-border bg-card p-3.5 space-y-2.5 shadow-sm hover:border-primary/40 transition-colors">
                <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: 'var(--theme-gradient)' }} />
                <div className="flex items-start justify-between gap-2 pl-1.5">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground text-sm truncate">{t.title || t.branch_name}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Building2 className="w-3 h-3" /> {t.branch_name}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge className={`${badgeMap[status.color]} text-[10px]`}>{status.label}</Badge>
                    <DaysRemainingBadge endDate={t.end_date} />
                  </div>
                </div>

                {t.target_count > 0 && (
                  <div className="pl-1.5">
                    <div className="flex items-center justify-between text-xs mb-0.5">
                      <span className="text-muted-foreground">Adet</span>
                      <span className="font-semibold tabular-nums">
                        {prog.actualCount} / {t.target_count}
                        <span className="text-muted-foreground ml-1">(%{(prog.countPct || 0).toFixed(0)})</span>
                      </span>
                    </div>
                    <Progress value={Math.min(prog.countPct || 0, 100)} className="h-1.5" />
                  </div>
                )}
                {t.target_premium > 0 && (
                  <div className="pl-1.5">
                    <div className="flex items-center justify-between text-xs mb-0.5">
                      <span className="text-muted-foreground">Brüt Prim</span>
                      <span className="font-semibold tabular-nums">
                        {formatPrimTRY(prog.actualPremium)} / {formatPrimTRY(t.target_premium)}
                        <span className="text-muted-foreground ml-1">(%{(prog.premiumPct || 0).toFixed(0)})</span>
                      </span>
                    </div>
                    <Progress value={Math.min(prog.premiumPct || 0, 100)} className="h-1.5" />
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}