import { useRef } from 'react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, CheckCircle2, FolderUp, Loader2, Trash2, Upload } from 'lucide-react';

const ALLOWED_EXT = /\.(xlsx|xls|csv|pdf)$/i;

function filterValidFiles(fileList) {
  return Array.from(fileList || []).filter(file => {
    const name = file?.name || '';
    if (!name || name.startsWith('.') || name.startsWith('~$')) return false;
    return ALLOWED_EXT.test(name);
  });
}

async function cloneFilesBeforeReset(fileList) {
  const valid = filterValidFiles(fileList);
  return Promise.all(
    valid.map(async (f) => {
      const relPath = f.webkitRelativePath || f.relativePath || '';
      try {
        const buf = await f.arrayBuffer();
        const memFile = new File([buf], f.name, {
          type: f.type || 'application/pdf',
          lastModified: f.lastModified || Date.now(),
        });
        Object.defineProperty(memFile, 'relativePath', { value: relPath, enumerable: true });
        return memFile;
      } catch {
        return f;
      }
    })
  );
}

export default function ImportCard({ title, description, hint, icon: Icon, busy, progress, batches = [], warnings = [], onDeleteWarning, onClearAllWarnings, onFiles, result }) {
  const inputRef = useRef(null);
  const folderInputRef = useRef(null);
  const activeBatches = batches.filter(b => b.status !== 'done');
  const showProgress = Boolean(busy || progress?.active || activeBatches.length > 0);
  const percent = Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0)));

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-foreground text-sm">{title}</p>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>

        <input
          ref={folderInputRef}
          type="file"
          webkitdirectory=""
          directory=""
          multiple
          className="hidden"
          onChange={async (event) => {
            const inputEl = event.target;
            const rawCount = inputEl.files?.length || 0;
            const files = await cloneFilesBeforeReset(inputEl.files);
            inputEl.value = '';
            if (files.length > 0) {
              onFiles(files);
            } else {
              toast.warning(rawCount === 0 ? 'Seçilen klasör boş' : 'Klasörde uygun PDF veya Excel belgesi bulunamadı');
            }
          }}
        />

        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.pdf"
          className="hidden"
          onChange={async (event) => {
            const inputEl = event.target;
            const files = await cloneFilesBeforeReset(inputEl.files);
            inputEl.value = '';
            if (files.length > 0) onFiles(files);
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            className="w-full gap-2"
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderUp className="w-4 h-4" />
            {showProgress ? 'Başka Şirket / Klasör Ekle' : 'Klasör Yükle (Şirket / Ay)'}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full gap-2"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="w-4 h-4" />
            {showProgress ? 'Başka Dosya Ekle' : 'Tekil Dosya Yükle'}
          </Button>
        </div>

        {batches.length > 0 ? (
          <div className="space-y-2.5 pt-1">
            {batches.map((batch) => {
              const bPct = Math.max(0, Math.min(100, Math.round(batch.percent ?? 0)));
              const isDone = batch.status === 'done';
              return (
                <div key={batch.id} className="space-y-1.5 rounded-md border border-border bg-background/70 p-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="text-foreground truncate flex items-center gap-1.5 min-w-0">
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                      )}
                      <span className="font-bold text-primary shrink-0">{batch.title}:</span>
                      <span className="truncate font-medium">{batch.label}</span>
                    </span>
                    <span className="text-primary tabular-nums shrink-0 font-bold">
                      %{bPct}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-muted overflow-hidden border border-border">
                    <div
                      className="h-full theme-accent-bar transition-all duration-300 ease-out"
                      style={{ width: `${bPct}%` }}
                    />
                  </div>
                  {batch.subtext && (
                    <p className="text-[11px] text-muted-foreground">{batch.subtext}</p>
                  )}
                  {batch.errors?.length > 0 && (
                    <div className="rounded bg-destructive/10 border border-destructive/30 px-2 py-1.5 space-y-0.5">
                      {batch.errors.map((err, idx) => (
                        <p key={idx} className="text-[11px] font-medium text-destructive flex items-start gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{err}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          showProgress && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-foreground truncate pr-2">
                  {progress?.label || 'Dosyalar işleniyor...'}
                </span>
                <span className="text-primary tabular-nums shrink-0">%{percent}</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-muted overflow-hidden border border-border">
                <div
                  className="h-full theme-accent-bar transition-all duration-300 ease-out"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )
        )}

        {warnings.length > 0 && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-destructive">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Dönem Uyumsuzluğu / Hatalı Belgeler ({warnings.length})</span>
              </div>
              {onClearAllWarnings && warnings.length > 1 && (
                <button
                  type="button"
                  onClick={onClearAllWarnings}
                  className="text-[11px] font-semibold text-destructive hover:underline flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-destructive/15"
                >
                  <Trash2 className="w-3 h-3" />
                  Tümünü Sil
                </button>
              )}
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
              {warnings.map((w) => (
                <div key={w.id} className="text-[11px] text-destructive flex items-center justify-between gap-2 bg-background/80 rounded px-2 py-1 border border-destructive/20">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-extrabold uppercase tracking-tight bg-destructive/15 px-1.5 py-0.5 rounded">
                      {w.company_name || 'Belirtilmemiş Şirket'}
                    </span>
                    <span className="font-semibold">{w.file_name}</span>
                    <span>— {w.error}</span>
                  </div>
                  {onDeleteWarning && (
                    <button
                      type="button"
                      onClick={() => onDeleteWarning(w)}
                      title="Bu hata kaydını sil"
                      className="shrink-0 p-1 rounded text-destructive hover:bg-destructive/15 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground min-h-[16px]">{result || hint}</p>
      </CardContent>
    </Card>
  );
}