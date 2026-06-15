import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, CheckCircle2, AlertCircle, Clock } from 'lucide-react';

// Eklenen kayıtların veri çıkarma (extraction) durumunu canlı izler
export default function ExtractionProgress({ recordIds }) {
  const [statuses, setStatuses] = useState({}); // id -> extraction_status
  const idsKey = recordIds.join(',');
  const pollRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const ids = recordIds;
    if (!ids || ids.length === 0) return;

    const fetchStatuses = async () => {
      try {
        const results = await Promise.all(
          ids.map(id => base44.entities.PolicyRecord.filter({ id }, null, 1).then(r => r?.[0]).catch(() => null))
        );
        if (cancelled) return;
        const map = {};
        results.forEach((rec, i) => {
          if (rec) map[ids[i]] = rec.extraction_status || 'pending';
        });
        setStatuses(map);
        // Hepsi bittiyse (completed/failed/duplicate) izlemeyi durdur
        const allDone = ids.every(id => ['completed', 'failed', 'duplicate'].includes(map[id]));
        if (allDone && pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      } catch {}
    };

    fetchStatuses();
    pollRef.current = setInterval(fetchStatuses, 3000);
    return () => {
      cancelled = true;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [idsKey]);

  const total = recordIds.length;
  const vals = Object.values(statuses);
  const completed = vals.filter(s => s === 'completed').length;
  const failed = vals.filter(s => s === 'failed').length;
  const processing = vals.filter(s => s === 'processing').length;
  const pending = total - completed - failed - processing;
  const finished = completed + failed;
  const percent = total > 0 ? Math.round((finished / total) * 100) : 0;
  const allDone = finished === total;

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-blue-800 flex items-center gap-1.5">
          {allDone ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          ) : (
            <Loader2 className="w-4 h-4 animate-spin" />
          )}
          {allDone ? 'Bilgi çıkarma tamamlandı' : 'Bilgiler çıkarılıyor...'}
        </p>
        <span className="text-xs font-bold text-blue-700">{finished}/{total}</span>
      </div>

      <div className="h-2 bg-blue-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${allDone ? 'bg-emerald-500' : 'bg-blue-500'}`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] font-medium">
        <span className="flex items-center gap-1 text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" /> Tamam: {completed}
        </span>
        {processing > 0 && (
          <span className="flex items-center gap-1 text-blue-700">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> İşleniyor: {processing}
          </span>
        )}
        {pending > 0 && (
          <span className="flex items-center gap-1 text-amber-600">
            <Clock className="w-3.5 h-3.5" /> Bekliyor: {pending}
          </span>
        )}
        {failed > 0 && (
          <span className="flex items-center gap-1 text-red-600">
            <AlertCircle className="w-3.5 h-3.5" /> Hatalı: {failed}
          </span>
        )}
      </div>
    </div>
  );
}