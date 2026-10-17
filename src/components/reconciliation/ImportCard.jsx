import { useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Upload } from 'lucide-react';

export default function ImportCard({ title, description, hint, icon: Icon, busy, onFiles, result }) {
  const inputRef = useRef(null);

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
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.pdf"
          className="hidden"
          onChange={(event) => {
            const files = Array.from(event.target.files || []);
            event.target.value = '';
            if (files.length > 0) onFiles(files);
          }}
        />

        <Button
          variant="outline"
          size="sm"
          className="w-full gap-2"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {busy ? 'Dosya okunuyor...' : 'Excel / PDF Yükle'}
        </Button>

        <p className="text-xs text-muted-foreground min-h-[16px]">{result || hint}</p>
      </CardContent>
    </Card>
  );
}