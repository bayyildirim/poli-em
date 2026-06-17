import React from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

// Bitiş tarihine kalan günü dikkat çekici şekilde gösterir.
export default function DaysRemainingBadge({ endDate, className = '' }) {
  if (!endDate) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(endDate + 'T00:00:00');
  const diffDays = Math.ceil((end - today) / (1000 * 60 * 60 * 24));

  let style, Icon, label;
  if (diffDays < 0) {
    style = 'bg-slate-200 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300 border-slate-300';
    Icon = CheckCircle2;
    label = 'Süre doldu';
  } else if (diffDays === 0) {
    style = 'bg-red-500 text-white border-red-600 animate-pulse';
    Icon = AlertTriangle;
    label = 'Son gün!';
  } else if (diffDays <= 7) {
    style = 'bg-red-500 text-white border-red-600 animate-pulse';
    Icon = AlertTriangle;
    label = `${diffDays} gün kaldı`;
  } else if (diffDays <= 30) {
    style = 'bg-amber-500 text-white border-amber-600';
    Icon = Clock;
    label = `${diffDays} gün kaldı`;
  } else {
    style = 'bg-emerald-500 text-white border-emerald-600';
    Icon = Clock;
    label = `${diffDays} gün kaldı`;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border shadow-sm ${style} ${className}`}>
      <Icon className="w-3.5 h-3.5" />
      {label}
    </span>
  );
}