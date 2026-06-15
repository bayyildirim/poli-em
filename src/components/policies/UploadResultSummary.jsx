import { CheckCircle2, SkipForward, AlertCircle, X, FileText } from 'lucide-react';
import ExtractionProgress from '@/components/policies/ExtractionProgress';

export default function UploadResultSummary({ result, onClose }) {
  if (!result) return null;
  const { success = 0, skipped = 0, errors = [], total = 0, branchName, addedNames = [], skippedNames = [], createdIds = [] } = result;

  return (
    <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" strokeWidth={2.25} />
          <div>
            <p className="text-sm font-bold text-emerald-800">Yükleme Tamamlandı</p>
            <p className="text-xs text-emerald-700">
              {branchName ? `${branchName} şubesine ` : ''}{total} dosya işlendi
            </p>
          </div>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2 text-center">
          <p className="text-2xl font-bold text-emerald-600">{success}</p>
          <p className="text-[11px] font-medium text-slate-600">Eklendi</p>
        </div>
        <div className="rounded-lg bg-white border border-amber-200 px-3 py-2 text-center">
          <p className="text-2xl font-bold text-amber-600">{skipped}</p>
          <p className="text-[11px] font-medium text-slate-600">Atlandı (Mükerrer)</p>
        </div>
        <div className="rounded-lg bg-white border border-red-200 px-3 py-2 text-center">
          <p className="text-2xl font-bold text-red-600">{errors.length}</p>
          <p className="text-[11px] font-medium text-slate-600">Hatalı</p>
        </div>
      </div>

      {createdIds.length > 0 && <ExtractionProgress recordIds={createdIds} />}

      {addedNames.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Sisteme eklenen dosyalar
          </p>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {addedNames.map((name, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-emerald-900 bg-white rounded-md px-2.5 py-1.5 border border-emerald-200">
                <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                <span className="truncate" title={name}>{name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {skippedNames.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-amber-700 flex items-center gap-1">
            <SkipForward className="w-3.5 h-3.5" /> Zaten kayıtlı olduğu için atlananlar
          </p>
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {skippedNames.map((name, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-amber-900 bg-white rounded-md px-2.5 py-1.5 border border-amber-200">
                <FileText className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                <span className="truncate" title={name}>{name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-red-700 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> Yüklenemeyen dosyalar
          </p>
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {errors.map((msg, i) => (
              <div key={i} className="text-xs text-red-900 bg-white rounded-md px-2.5 py-1.5 border border-red-200 break-all">
                {msg}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}