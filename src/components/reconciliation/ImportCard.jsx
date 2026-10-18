import { useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FolderUp, Loader2, Upload } from 'lucide-react';

const ALLOWED_EXT = /\.(xlsx|xls|csv|pdf)$/i;

function filterValidFiles(fileList) {
  return Array.from(fileList || []).filter(file => {
    const name = file?.name || '';
    if (!name || name.startsWith('.') || name.startsWith('~$')) return false;
    return ALLOWED_EXT.test(name);
  });
}

export default function ImportCard({ title, description, hint, icon: Icon, busy, progress, batches = [], onFiles, result }) {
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
          onChange={(event) => {
            const files = filterValidFiles(event.target.files);
            if (files.length > 0) onFiles(files);
          }}
        />

        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.pdf"
          className="hidden"
          onChange={(event) => {
            const files = filterValidFiles(event.target.files);
            if (files.length > 0) onFiles(files);
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            variant="default"
            size="sm"
            className="w-full gap-2"
            onClick={() => {
              if (folderInputRef.current) {
                folderInputRef.current.value = '';
                folderInputRef.current.click();
              }
            }}
          >
            <FolderUp className="w-4 h-4" />
            {showProgress ? 'Başka Şirket / Klasör Ekle' : 'Klasör Yükle (Şirket / Ay)'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="w-full gap-2"
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.value = '';
                inputRef.current.click();
              }
            }}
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
                <div key={batch.id} className="space-y-1 rounded-md border border-border/70 bg-background/50 p-2">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="text-foreground truncate flex items-center gap-1.5">
                      {!isDone && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />}
                      <span className="font-bold text-primary">{batch.title}:</span>
                      <span className="truncate font-medium">{batch.label}</span>
                    </span>
                    <span className="text-primary tabular-nums shrink-0">
                      {batch.done}/{batch.total} • %{bPct}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-muted overflow-hidden border border-border">
                    <div
                      className="h-full theme-accent-bar transition-all duration-300 ease-out"
                      style={{ width: `${bPct}%` }}
                    />
                  </div>
                  {batch.subtext && (
                    <p className="text-[11px] text-muted-foreground">{batch.subtext}</p>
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

        <p className="text-xs text-muted-foreground min-h-[16px]">{result || hint}</p>
      </CardContent>
    </Card>
  );
}