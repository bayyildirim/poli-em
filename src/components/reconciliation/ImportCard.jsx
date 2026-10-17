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

export default function ImportCard({ title, description, hint, icon: Icon, busy, onFiles, result }) {
  const inputRef = useRef(null);
  const folderInputRef = useRef(null);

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
            event.target.value = '';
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
            event.target.value = '';
            if (files.length > 0) onFiles(files);
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            variant="default"
            size="sm"
            className="w-full gap-2"
            disabled={busy}
            onClick={() => folderInputRef.current?.click()}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderUp className="w-4 h-4" />}
            {busy ? 'Okunuyor...' : 'Klasör Yükle (Şirket / Ay)'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="w-full gap-2"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {busy ? 'Okunuyor...' : 'Tekil Dosya Yükle'}
          </Button>
        </div>

        <p className="text-xs text-muted-foreground min-h-[16px]">{result || hint}</p>
      </CardContent>
    </Card>
  );
}