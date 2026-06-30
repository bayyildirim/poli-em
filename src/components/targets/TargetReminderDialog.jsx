import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Goal, Building2, AlertTriangle, Clock } from 'lucide-react';
import { calcTargetProgress, getTargetStatus, formatPrimTRY } from '@/lib/targetUtils';

// Belli aralıklarla (varsayılan 60 dk) tekrar göster
const REMIND_INTERVAL_MS = 60 * 60 * 1000;

const badgeMap = {
  emerald: 'bg-muted text-foreground border border-border',
  blue: 'bg-muted text-foreground border border-border',
  amber: 'bg-muted text-foreground border border-border',
  red: 'bg-muted text-foreground border border-border',
  slate: 'bg-muted text-muted-foreground border border-border',
};

// Şubenin toplam hedef gerçekleşme ortalamasına göre dönüşümlü motive edici mesajlar (TSY Sigorta vurgusuyla)
const motivationMap = [
  {
    min: 100,
    texts: [
      '🎉 Muhteşem! Tüm hedeflerinizi tamamladınız. Bu başarı hem sizin hem de TSY Sigorta ailesi için çok değerli. Aynı azimle devam!',
      '🏆 Zirvedesiniz! Tüm hedefler tamam. TSY Sigorta sizinle gurur duyuyor — bu ivmeyi koruyun!',
      '⭐ Harika iş! Hedeflerin tamamını yakaladınız. Şimdi yeni rekorlara hazır olun!',
    ],
  },
  {
    min: 75,
    texts: [
      '💪 Harikasınız! Hedeflerinizin büyük kısmını tamamladınız. Son bir gayretle zirveyi yakalayın — TSY Sigorta size güveniyor!',
      '🔝 Çok az kaldı! Birkaç poliçe daha ile hedefin tamamını tamamlayacaksınız. Hadi devam!',
      '✨ Muhteşem ilerleme! Bitiş çizgisi göründü, son sprinti atın — TSY Sigorta sizinle!',
    ],
  },
  {
    min: 50,
    texts: [
      '🚀 Yarı yolu geçtiniz! Bu tempoyu koruyun, hedefler artık çok yakın. Bu hedefler sizin ve TSY Sigorta için çok önemli!',
      '📈 Güzel gidiyorsunuz! Yarıyı aştınız, ivmeyi artırın ve hedefe kilitlenin!',
      '⚡ Yolun yarısındasınız! Her yeni poliçe sizi zirveye bir adım daha yaklaştırıyor.',
    ],
  },
  {
    min: 25,
    texts: [
      '🌱 İyi bir başlangıç! İvmeyi artırma zamanı. Her yeni poliçe sizi hedeflere ve TSY Sigorta başarısına yaklaştırır.',
      '🌟 Güzel başladınız! Şimdi gaza basın, hedefler hayal değil — birlikte başaracağız!',
      '🎯 İlk adımlar atıldı! Temponuzu yükseltin, fark yaratma zamanı geldi.',
    ],
  },
  {
    min: 0,
    texts: [
      '🔥 Şimdi tam zamanı! Hedeflerinize ilk adımı atın. Bu hedefler sizin ve TSY Sigorta için çok önemli — birlikte başaracağız!',
      '💥 Hadi başlayalım! İlk poliçeyle ivmeyi yakalayın. TSY Sigorta size güveniyor!',
      '🚦 Başlama vakti! Bugün atacağınız adım, yarının başarısını getirir. Hadi!',
    ],
  },
];

const getMotivationTexts = (pct) =>
  (motivationMap.find(m => (pct || 0) >= m.min) || motivationMap[motivationMap.length - 1]).texts;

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

  // Şubenin ortalama gerçekleşme yüzdesine göre dönüşümlü motivasyon mesajları
  const overallAvgPct = myTargets.length
    ? myTargets.reduce((sum, t) => sum + Math.min(calcTargetProgress(t, records).overallPct || 0, 100), 0) / myTargets.length
    : 0;
  const motivationTexts = getMotivationTexts(overallAvgPct);

  const [msgIndex, setMsgIndex] = useState(0);
  const [fadeIn, setFadeIn] = useState(true);
  useEffect(() => {
    if (motivationTexts.length <= 1) return;
    const interval = setInterval(() => {
      setFadeIn(false);
      setTimeout(() => {
        setMsgIndex(i => (i + 1) % motivationTexts.length);
        setFadeIn(true);
      }, 400);
    }, 4000);
    return () => clearInterval(interval);
  }, [motivationTexts.length]);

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

  const currentMessage = motivationTexts.length
    ? motivationTexts[msgIndex % motivationTexts.length]
    : '';

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg p-0 overflow-hidden gap-0">
        {/* Sade, klas başlık */}
        <DialogHeader className="px-6 py-5 border-b border-border bg-muted/30">
          <DialogTitle className="flex items-center gap-3 text-foreground">
            <span className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary">
              <Goal className="w-5 h-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">Şube Hedefleriniz</span>
          </DialogTitle>
        </DialogHeader>

        <div className="px-6 py-5 space-y-4">
          <div className="relative overflow-hidden rounded-2xl bg-[length:200%_200%] bg-gradient-to-r from-fuchsia-600 via-rose-500 to-violet-600 px-6 py-6 text-center text-lg sm:text-xl font-extrabold text-white leading-snug tracking-tight shadow-2xl shadow-fuchsia-500/40 ring-2 ring-white/30 animate-[gradient-shift_4s_ease_infinite] [text-shadow:0_2px_8px_rgba(0,0,0,0.35)]">
            {/* Kayan parıltı efekti */}
            <span className="pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_2.2s_infinite] bg-gradient-to-r from-transparent via-white/40 to-transparent" />
            <span className={`relative block transition-all duration-500 ${fadeIn ? 'opacity-100 scale-100' : 'opacity-0 scale-95'}`}>{currentMessage}</span>
          </div>

          {daysLeft != null && daysLeft <= 7 && (
            <div className="relative overflow-hidden flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-red-500 to-red-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-red-500/30 ring-1 ring-red-400/50 animate-[pulse_1.8s_ease-in-out_infinite]">
              <span className="pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_2s_infinite] bg-gradient-to-r from-transparent via-white/30 to-transparent" />
              <AlertTriangle className="w-5 h-5 text-white shrink-0 relative" />
              <span className="relative">Dikkat! En yakın hedefinizin bitmesine {daysLeft <= 0 ? 'bugün son gün' : `${daysLeft} gün kaldı`}.</span>
            </div>
          )}

          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
          {myTargets.map(t => {
            const prog = calcTargetProgress(t, records);
            const status = getTargetStatus(prog.overallPct, t.end_date, prog.allComplete);
            return (
              <div key={t.id} className="rounded-xl border border-border bg-muted/30 p-4 space-y-3 hover:border-primary/40 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate">{t.title || t.branch_name}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Building2 className="w-3 h-3" /> {t.branch_name}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge className={`${badgeMap[status.color]} text-[10px]`}>{status.label}</Badge>
                    {t.end_date && (() => {
                      const today = new Date(); today.setHours(0, 0, 0, 0);
                      const d = Math.ceil((new Date(t.end_date + 'T00:00:00') - today) / 86400000);
                      if (d < 0) return null;
                      const urgent = d <= 7;
                      return (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${urgent ? 'bg-primary/10 text-primary border-primary/30' : 'bg-muted text-muted-foreground border-border'}`}>
                          <Clock className="w-3 h-3" />
                          {d === 0 ? 'Son gün' : `${d} gün kaldı`}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {t.target_count > 0 && (
                  <div>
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
                  <div>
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