import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertTriangle, Trash2, Eye, Loader2, Copy, Check } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * Aynı poliçe no ile mükerrer olarak tespit edilmiş ama henüz silinmemiş kayıtları gösterir.
 * Kullanıcı her birini açıp kontrol edebilir veya onaylayarak silebilir.
 */
export default function PendingDuplicatesPanel({ records, onView, onDelete }) {
  const [confirmRecord, setConfirmRecord] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(0);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [copied, setCopied] = useState(false);

  const byId = new Map(records.map(r => [r.id, r]));
  const findOriginal = (r) => {
    if (r.extracted_data?._duplicate_of && byId.has(r.extracted_data._duplicate_of)) {
      return byId.get(r.extracted_data._duplicate_of);
    }
    const pno = r.extracted_data?._duplicate_police_no || r.extracted_data?.police_no;
    if (!pno) return null;
    return records.find(o =>
      o.id !== r.id &&
      !o.extracted_data?._duplicate_of &&
      (o.extracted_data?.police_no === pno)
    ) || null;
  };

  // Sadece eşleşen orijinal kaydı hâlâ mevcut olanları göster.
  // Eşleşeni silinmişse artık mükerrer değildir, uyarı gösterme.
  const pending = records.filter(r =>
    (r.extracted_data?._duplicate_of || r.extracted_data?._duplicate_police_no) && findOriginal(r)
  );
  if (pending.length === 0) return null;

  const allSelected = pending.length > 0 && selectedIds.size === pending.length;
  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(pending.map(r => r.id)));
  };
  const toggleOne = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleConfirmDelete = async (recordToDelete) => {
    if (!recordToDelete) return;
    setDeletingId(recordToDelete.id);
    try {
      await onDelete(recordToDelete);
    } finally {
      setDeletingId(null);
      setConfirmRecord(null);
    }
  };

  const handleCopy = async () => {
    const toCopy = selectedIds.size > 0 ? pending.filter(r => selectedIds.has(r.id)) : pending;
    const lines = toCopy.map((r) => {
      const original = findOriginal(r);
      const pno = r.extracted_data?._duplicate_police_no || r.extracted_data?.police_no || '-';
      let line = `${r.file_name}\t${r.branch_name || ''}\tPoliçe No: ${pno}`;
      if (original) {
        line += `\tAynısı: ${original.file_name} (${original.branch_name || ''})`;
      }
      return line;
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard erişimi yoksa sessizce geç
    }
  };

  const handleBulkDelete = async () => {
    const toDelete = pending.filter(r => selectedIds.has(r.id));
    setBulkDeleting(true);
    setBulkProgress(0);
    try {
      for (let i = 0; i < toDelete.length; i++) {
        await onDelete(toDelete[i]);
        setBulkProgress(i + 1);
      }
    } finally {
      setBulkDeleting(false);
      setBulkProgress(0);
      setSelectedIds(new Set());
      setConfirmBulk(false);
    }
  };

  return (
    <Card className="border-2 border-border bg-muted/40 shadow-sm">
      <CardContent className="p-4 md:p-5">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <AlertTriangle className="w-5 h-5 text-muted-foreground shrink-0" />
          <h2 className="text-sm md:text-base font-bold text-foreground flex-1">
            {pending.length} Olası Mükerrer Kayıt — Onayınız Bekleniyor
          </h2>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
              <Checkbox checked={allSelected} onCheckedChange={toggleAll} />
              Tümünü Seç
            </label>
            <Button
              variant="outline" size="sm" className="h-7 text-xs"
              onClick={handleCopy}
            >
              {copied
                ? <><Check className="w-3.5 h-3.5 text-green-600" /> Kopyalandı</>
                : <><Copy className="w-3.5 h-3.5" /> Kopyala {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}</>}
            </Button>
            <Button
              variant="destructive" size="sm" className="h-7 text-xs"
              disabled={selectedIds.size === 0 || bulkDeleting}
              onClick={() => setConfirmBulk(true)}
            >
              {bulkDeleting
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {bulkProgress}/{selectedIds.size}</>
                : <><Trash2 className="w-3.5 h-3.5" /> Seçilenleri Sil ({selectedIds.size})</>}
            </Button>
          </div>
        </div>
        <p className="text-xs md:text-sm text-muted-foreground mb-3">
          Aşağıdaki dosyalar farklı isimde olsa da aynı poliçe numarasına sahip başka bir kayıtla eşleşiyor.
          Kontrol edip mükerrer olduğundan eminseniz silebilirsiniz.
        </p>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {pending.map((r) => {
            const original = findOriginal(r);
            return (
            <div key={r.id} className="bg-muted/30 rounded-lg px-3 py-2 border border-border">
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={selectedIds.has(r.id)}
                  onCheckedChange={() => toggleOne(r.id)}
                  className="shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-foreground truncate" title={r.file_name}>{r.file_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.branch_name} • Poliçe No: <span className="font-semibold">{r.extracted_data?._duplicate_police_no || r.extracted_data?.police_no || '-'}</span>
                  </div>
                  {r.folder_path && (
                    <div className="text-xs text-muted-foreground truncate font-mono" title={r.folder_path}>📁 {r.folder_path}</div>
                  )}
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onView(r)} title="Görüntüle">
                  <Eye className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost" size="icon"
                  className="h-8 w-8 text-red-500 hover:text-red-600"
                  onClick={() => setConfirmRecord(r)}
                  title="Mükerrer olarak sil"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              <div className="mt-1.5 pt-1.5 border-t border-dashed border-border flex items-center gap-2 text-xs">
                <span className="text-muted-foreground shrink-0">↳ Aynısı:</span>
                {original ? (
                  <>
                    <button
                      onClick={() => onView(original)}
                      className="flex items-center gap-1.5 min-w-0 text-left text-blue-600 dark:text-blue-400 hover:underline"
                      title={original.file_name}
                    >
                      <span className="font-medium truncate">{original.file_name}</span>
                      <span className="text-muted-foreground shrink-0">({original.branch_name})</span>
                      {original.folder_path && (
                        <span className="text-muted-foreground shrink-0 font-mono truncate" title={original.folder_path}>📁 {original.folder_path}</span>
                      )}
                    </button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 ml-auto" onClick={() => onView(original)} title="Eşleşen kaydı görüntüle">
                      <Eye className="w-4 h-4" />
                    </Button>
                  </>
                ) : (
                  <span className="text-muted-foreground italic">Eşleşen kayıt bulunamadı (silinmiş olabilir)</span>
                )}
              </div>
            </div>
          );})}
        </div>
      </CardContent>

      <AlertDialog open={!!confirmRecord} onOpenChange={(open) => !open && !deletingId && setConfirmRecord(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5" />
              Hangi Kayıt Silinsin?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Aynı poliçe numarasına
              ({confirmRecord?.extracted_data?._duplicate_police_no || confirmRecord?.extracted_data?.police_no}) sahip
              iki kayıt var. Silmek istediğinizi seçin. Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {(() => {
            const original = confirmRecord ? findOriginal(confirmRecord) : null;
            return (
              <div className="space-y-2 py-1">
                <button
                  disabled={!!deletingId}
                  onClick={() => handleConfirmDelete(confirmRecord)}
                  className="w-full text-left rounded-lg border border-amber-300 dark:border-amber-500/40 bg-muted/40 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 px-3 py-2.5 transition-colors disabled:opacity-50"
                >
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 uppercase tracking-wide">Yeni Kayıt (bu)</div>
                  <div className="text-sm font-medium text-foreground truncate" title={confirmRecord?.file_name}>{confirmRecord?.file_name}</div>
                  <div className="text-xs text-muted-foreground">{confirmRecord?.branch_name}</div>
                </button>
                {original ? (
                  <button
                    disabled={!!deletingId}
                    onClick={() => handleConfirmDelete(original)}
                    className="w-full text-left rounded-lg border border-border bg-muted/50 hover:bg-muted px-3 py-2.5 transition-colors disabled:opacity-50"
                  >
                    <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Eski Kayıt (eşleşen)</div>
                    <div className="text-sm font-medium text-foreground truncate" title={original.file_name}>{original.file_name}</div>
                    <div className="text-xs text-muted-foreground">{original.branch_name}</div>
                  </button>
                ) : (
                  <div className="text-xs text-muted-foreground italic px-1">Eşleşen eski kayıt bulunamadı (silinmiş olabilir).</div>
                )}
              </div>
            );
          })()}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!deletingId}>İptal</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmBulk} onOpenChange={(open) => !open && !bulkDeleting && setConfirmBulk(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5" />
              Seçili Mükerrer Kayıtları Sil
            </AlertDialogTitle>
            <AlertDialogDescription>
              Seçili <span className="font-medium">{selectedIds.size}</span> kaydı silmek istediğinize emin misiniz?
              Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDelete} className="bg-red-600 hover:bg-red-700" disabled={bulkDeleting}>
              {bulkDeleting ? <><Loader2 className="w-4 h-4 animate-spin" /> {bulkProgress}/{selectedIds.size}</> : 'Evet, Sil'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}