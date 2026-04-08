import React from 'react';
import { AlertTriangle, CheckCircle, Gauge } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

export default function QuotaIndicator({ trafikOran, quota, companyName, count, lowProduction }) {
  if (quota == null) return null;

  const noQuota = quota >= 100;
  const lowCount = typeof count === 'number' && count < 5;
  const isOver = !noQuota && trafikOran > quota;
  const ratio = noQuota ? 0 : Math.min(trafikOran / quota, 2);
  const pct = noQuota ? Math.min((trafikOran / 100) * 100, 100) : Math.min(ratio * 100, 100);

  // Color thresholds
  let barColor = 'bg-emerald-500';
  let textColor = 'text-emerald-700';
  let bgTint = '';
  if (!noQuota && isOver && (lowCount || lowProduction)) {
    // Aşım var ama düşük üretim payı veya az poliçe — sarı uyarı
    barColor = 'bg-amber-500';
    textColor = 'text-amber-600';
    bgTint = 'bg-amber-50/50';
  } else if (!noQuota && ratio >= 1) {
    barColor = 'bg-red-500';
    textColor = 'text-red-600';
    bgTint = 'bg-red-50';
  } else if (!noQuota && ratio >= 0.85) {
    barColor = 'bg-amber-500';
    textColor = 'text-amber-600';
    bgTint = 'bg-amber-50/50';
  }

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md cursor-default ${bgTint}`}>
            <div className="w-4 flex items-center justify-center shrink-0">
              {isOver && !lowCount && !lowProduction ? (
                <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
              ) : (isOver && (lowCount || lowProduction)) || (!noQuota && ratio >= 0.85) ? (
                <Gauge className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
              )}
            </div>
            <div className="w-12 h-1.5 rounded-full bg-slate-200 overflow-hidden shrink-0">
              <div
                className={`h-full rounded-full ${barColor} transition-all duration-500`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className={`w-[52px] text-right text-[10px] font-bold tabular-nums ${textColor} whitespace-nowrap shrink-0`}>
              {trafikOran.toFixed(0)}
              <span className="text-[9px] font-normal text-muted-foreground">/{quota}%</span>
            </span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs">
          <div className="space-y-1.5 py-0.5">
            <p className="font-semibold text-xs">{companyName}</p>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Trafik Oranı:</span>
              <span className={`text-xs font-bold ${textColor}`}>%{trafikOran.toFixed(1)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Kota Sınırı:</span>
              <span className="text-xs font-bold">%{quota}</span>
            </div>
            {/* Visual bar in tooltip */}
            <div className="relative w-full h-2.5 rounded-full bg-slate-100 overflow-hidden mt-1">
              <div
                className={`h-full rounded-full ${barColor} transition-all`}
                style={{ width: `${Math.min((trafikOran / Math.max(quota * 1.5, trafikOran * 1.2)) * 100, 100)}%` }}
              />
              {/* Quota line marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-slate-800"
                style={{ left: `${Math.min((quota / Math.max(quota * 1.5, trafikOran * 1.2)) * 100, 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>0%</span>
              <span>Sınır: %{quota}</span>
            </div>
            {isOver && !lowCount && !lowProduction && (
              <p className="text-[10px] text-red-600 font-medium mt-0.5">
                ⚠ Kota %{(trafikOran - quota).toFixed(1)} aşıldı
              </p>
            )}
            {isOver && (lowCount || lowProduction) && (
              <p className="text-[10px] text-amber-600 font-medium mt-0.5">
                ⚠ Kota aşıldı — üretim düşük, geçici izinli
              </p>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function QuotaSummaryBadge({ companyTrafficInfo }) {
  const hardOverCount = Object.values(companyTrafficInfo).filter(i => i.isOverQuota && !i.lowProduction).length;
  const softOverCount = Object.values(companyTrafficInfo).filter(i => i.isOverQuota && i.lowProduction).length;
  const warnCount = Object.values(companyTrafficInfo).filter(i => {
    if (!i.quota) return false;
    const ratio = i.trafikOran / i.quota;
    return ratio >= 0.85 && ratio < 1;
  }).length;

  if (hardOverCount === 0 && softOverCount === 0 && warnCount === 0) return null;

  return (
    <div className="inline-flex items-center gap-1.5 ml-2">
      {hardOverCount > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
          <AlertTriangle className="w-3 h-3" />
          {hardOverCount} aşım
        </span>
      )}
      {softOverCount > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold">
          <Gauge className="w-3 h-3" />
          {softOverCount} izinli
        </span>
      )}
      {warnCount > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold">
          <Gauge className="w-3 h-3" />
          {warnCount} uyarı
        </span>
      )}
    </div>
  );
}