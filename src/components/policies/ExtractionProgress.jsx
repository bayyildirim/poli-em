import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, CheckCircle2, AlertCircle, Clock, ChevronDown, ChevronRight, FolderOpen } from 'lucide-react';

// Eklenen kayıtların veri çıkarma (extraction) durumunu canlı izler.
// Kayıtların klasör yollarını da gösterir — böylece hangi dosyanın hangi
// klasörden geldiği ve neden işlenmediği hızlıca görülür.
export default function ExtractionProgress({ recordIds }) {
  const [records, setRecords] = useState({}); // id -> { extraction_status, file_name, folder_path, branch_name }
  const [showList, setShowList] = useState(false);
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
          if (rec) map[ids[i]] = {
            extraction_status: rec.extraction_status || 'pending',
            file_name: rec.file_name || '',
            folder_path: rec.folder_path || '',
            branch_name: rec.branch_name || '',
          };
        });
        setRecords(map);
        // Hepsi bittiyse (completed/failed/duplicate) izlemeyi durdur
        const allDone = ids.every(id => ['completed', 'failed', 'duplicate'].includes(map[id]?.extraction_status));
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
  const vals = Object.values(records);
  const completed = vals.filter(s => s.extraction_status === 'completed').length;
  const failed = vals.filter(s => s.extraction_status === 'failed').length;
  const processing = vals.filter(s => s.extraction_status === 'processing').length;
  const pending = total - completed - failed - processing;
  const finished = completed + failed;
  const percent = total > 0 ? Math.round((finished / total) * 100) : 0;
  const allDone = finished === total;

  // Klasör yolunu kısa göster: POLİTASİS kayıtlarında üst klasör ile birleştir
  const formatFolderPath = (folderPath, fileName) => {
    if (!folderPath) return '—';
    const segs = folderPath.split(/[/\\]/).filter(Boolean);
    const last = segs[segs.length - 1] || '';
    const isPolitasis = last.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase().includes('POLITASIS');
    let parent = segs.length >= 2 ? segs[segs.length - 2] : '';
    if (isPolitasis && !parent) {
      const MONTHS = ['', 'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
      const m = String(fileName || '').match(/^\d+[-.]\d{1,2}[-.](\d{1,2})/);
      if (m) { const mo = parseInt(m[1], 10); if (mo >= 1 && mo <= 12) parent = MONTHS[mo]; }
    }
    const display = isPolitasis && parent ? `${parent}/${last}` : last;
    return display.toLocaleUpperCase('tr-TR');
  };

  const statusColor = (s) => {
    if (s === 'completed') return 'text-emerald-600';
    if (s === 'failed') return 'text-red-600';
    if (s === 'processing') return 'text-blue-600';
    return 'text-amber-600';
  };

  return (
    <div className="rounded-lg border border-blue-200 bg-muted/40 p-3 space-y-2">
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

      {/* Klasör yolu listesi — hangi dosyanın hangi klasörden geldiğini göster */}
      {total > 0 && (
        <div className="border-t border-blue-100 pt-2">
          <button
            type="button"
            onClick={() => setShowList(v => !v)}
            className="flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900"
          >
            {showList ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Klasör yollarını göster ({total})
          </button>
          {showList && (
            <div className="mt-1.5 max-h-48 overflow-y-auto space-y-1 pr-1">
              {recordIds.map(id => {
                const r = records[id];
                if (!r) return (
                  <div key={id} className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="truncate">yükleniyor...</span>
                  </div>
                );
                return (
                  <div key={id} className="flex items-start gap-2 text-[10px] py-0.5">
                    <span className={`shrink-0 font-semibold ${statusColor(r.extraction_status)}`}>
                      {r.extraction_status === 'completed' ? '✓' : r.extraction_status === 'failed' ? '✗' : r.extraction_status === 'processing' ? '⟳' : '⏳'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground" title={r.file_name}>
                        {r.file_name || 'ADSIZ'}
                      </p>
                      <p className="flex items-center gap-1 text-muted-foreground truncate" title={r.folder_path}>
                        <FolderOpen className="w-2.5 h-2.5 shrink-0" />
                        {r.branch_name ? `${r.branch_name} · ` : ''}{formatFolderPath(r.folder_path, r.file_name)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}