import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

export default function DuplicateCleanupModal({ duplicateResult, onClose }) {
  if (!duplicateResult) return null;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Mükerrer Kayıtlar İşaretlendi</DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-4 py-4">
          <div className="bg-orange-50 border border-orange-200 text-orange-800 p-3 rounded-lg text-sm">
            <p><strong>{duplicateResult.deleted_count}</strong> adet kayıt sistemde mükerrer olarak işaretlendi ve gizlendi.</p>
            <p className="mt-1">Bu dosyalar diskinizde hala bulunuyor olabilir. Aşağıdaki listeyi kopyalayarak diskinizden silebilirsiniz.</p>
          </div>
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={() => {
              const text = (duplicateResult.details || []).map(d => {
                const folder = d.folder_path ? d.folder_path.split(/[/\\]/).filter(Boolean).pop() : '';
                return `Şube: ${d.branch_name || '-'} | Klasör: ${folder || '-'} | Dosya: ${d.file_name || '-'}`;
              }).join('\n');
              navigator.clipboard.writeText(text);
              toast.success('Dosya yolları kopyalandı');
            }}>
              <Copy className="w-4 h-4 mr-2" />
              Listeyi Kopyala
            </Button>
          </div>
          <div className="bg-muted/40 border rounded-lg p-3 max-h-[400px] overflow-y-auto font-mono text-xs space-y-2">
            {(duplicateResult.details || []).length === 0 ? (
              <p className="text-muted-foreground">Detay bulunamadı.</p>
            ) : (
              (duplicateResult.details || []).map((d, i) => {
                const folder = d.folder_path ? d.folder_path.split(/[/\\]/).filter(Boolean).pop() : '';
                return (
                  <div key={i} className="pb-2 border-b border-slate-200 last:border-0">
                    <div className="font-semibold text-slate-800">{d.file_name}</div>
                    <div className="text-slate-500 mt-1">Şube: {d.branch_name} | Klasör: {folder}</div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}