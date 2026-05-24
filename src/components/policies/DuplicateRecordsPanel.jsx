import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

export default function DuplicateRecordsPanel({ records }) {
  if (!records || records.length === 0) return null;

  const buildFullPath = (r) => {
    if (r.folder_path) {
      return `${r.folder_path.replace(/[/\\]+$/, '')}\\${r.file_name || ''}`;
    }
    return r.file_name || '';
  };

  return (
    <Card className="border border-slate-300 bg-slate-100/50 shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Mükerrer Dosya Yolları ({records.length})</h2>
            <p className="text-xs text-slate-600 mt-1">Bu dosyalar diskte fiziksel olarak duruyor ama listede gizli. Manuel silmek için aşağıdaki tam yolları kullanabilirsiniz.</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
            onClick={() => {
              const text = records.map(r => `${r.branch_name || 'Yok'} | ${buildFullPath(r)}`).join('\n');
              navigator.clipboard.writeText(text);
              toast.success('Dosya yolları panoya kopyalandı');
            }}
          >
            <Copy className="w-4 h-4 mr-2" />
            Tümünü Kopyala
          </Button>
        </div>
        <div className="max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-md divide-y divide-slate-100">
          {records.map(r => {
            const fullPath = buildFullPath(r);
            return (
              <div key={r.id} className="px-3 py-2 text-[11px] flex items-start gap-2 hover:bg-slate-50">
                <span className="font-semibold text-slate-700 shrink-0 min-w-[100px]">{r.branch_name || '—'}</span>
                <span className="text-slate-600 break-all flex-1 font-mono">{fullPath}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(fullPath);
                    toast.success('Yol kopyalandı');
                  }}
                  className="text-slate-400 hover:text-slate-700 shrink-0"
                  title="Sadece bu yolu kopyala"
                >
                  <Copy className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}