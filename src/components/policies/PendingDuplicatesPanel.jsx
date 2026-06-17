import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Trash2, Eye, X, Loader2 } from 'lucide-react';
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

  const pending = records.filter(r => r.extracted_data?._duplicate_of || r.extracted_data?._duplicate_police_no);
  if (pending.length === 0) return null;

  const handleConfirmDelete = async () => {
    if (!confirmRecord) return;
    setDeletingId(confirmRecord.id);
    try {
      await onDelete(confirmRecord);
    } finally {
      setDeletingId(null);
      setConfirmRecord(null);
    }
  };

  return (
    <Card className="border-2 border-amber-300 bg-amber-50/70 shadow-sm">
      <CardContent className="p-4 md:p-5">
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <h2 className="text-sm md:text-base font-bold text-amber-800">
            {pending.length} Olası Mükerrer Kayıt — Onayınız Bekleniyor
          </h2>
        </div>
        <p className="text-xs md:text-sm text-amber-700 mb-3">
          Aşağıdaki dosyalar farklı isimde olsa da aynı poliçe numarasına sahip başka bir kayıtla eşleşiyor.
          Kontrol edip mükerrer olduğundan eminseniz silebilirsiniz.
        </p>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {pending.map((r) => {
            const original = findOriginal(r);
            return (
            <div key={r.id} className="bg-white rounded-lg px-3 py-2 border border-amber-200">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-800 truncate" title={r.file_name}>{r.file_name}</div>
                  <div className="text-xs text-slate-500">
                    {r.branch_name} • Poliçe No: <span className="font-semibold">{r.extracted_data?._duplicate_police_no || r.extracted_data?.police_no || '-'}</span>
                  </div>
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
              <div className="mt-1.5 pt-1.5 border-t border-dashed border-amber-200 flex items-center gap-2 text-xs">
                <span className="text-slate-400 shrink-0">↳ Aynısı:</span>
                {original ? (
                  <button
                    onClick={() => onView(original)}
                    className="flex items-center gap-1.5 min-w-0 text-left text-blue-600 hover:underline"
                    title={original.file_name}
                  >
                    <span className="font-medium truncate">{original.file_name}</span>
                    <span className="text-slate-400 shrink-0">({original.branch_name})</span>
                  </button>
                ) : (
                  <span className="text-slate-400 italic">Eşleşen kayıt bulunamadı (silinmiş olabilir)</span>
                )}
              </div>
            </div>
          );})}
        </div>
      </CardContent>

      <AlertDialog open={!!confirmRecord} onOpenChange={(open) => !open && setConfirmRecord(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5" />
              Mükerrer Kaydı Sil
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium">{confirmRecord?.file_name}</span> dosyası aynı poliçe numarasına
              ({confirmRecord?.extracted_data?._duplicate_police_no || confirmRecord?.extracted_data?.police_no}) sahip
              başka bir kayıtla mükerrer görünüyor. Bu kaydı silmek istediğinize emin misiniz? Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>İptal</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete} className="bg-red-600 hover:bg-red-700">
              {deletingId ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Evet, Sil'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}