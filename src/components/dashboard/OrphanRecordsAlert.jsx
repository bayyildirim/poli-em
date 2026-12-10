import React, { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Trash2, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * Diskte bulunamayan (silinmiş / yeniden adlandırılmış) dosyalara ait kayıtları uyarı olarak
 * listeler. Silme otomatik değildir; kullanıcı tek tıkla temizler.
 */
export default function OrphanRecordsAlert() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [confirmIds, setConfirmIds] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke('orphanRecords', { action: 'list' });
      setRecords(res.data?.records || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const remove = async (ids) => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('orphanRecords', { action: 'delete', ids });
      const deleted = res.data?.deleted ?? ids.length;
      setRecords(prev => prev.filter(r => !ids.includes(r.id)));
      toast({ title: `${deleted} kayıt silindi`, description: 'Diskte bulunamayan kayıtlar temizlendi.' });
    } catch (e) {
      toast({ title: 'Silinemedi', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
      setConfirmIds(null);
    }
  };

  if (loading || records.length === 0) return null;

  const confirmCount = confirmIds?.length || 0;
  const replacedRecords = records.filter(r => r.replaced_by);

  return (
    <Card className="border-2 border-orange-400 dark:border-orange-500/50 bg-orange-50/60 dark:bg-orange-500/10 shadow-sm">
      <CardContent className="p-4 md:p-5">
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0" />
          <h2 className="text-sm md:text-base font-bold text-orange-700 dark:text-orange-400 flex-1">
            UYARI: {records.length} Kayıt — Dosya Diskte Bulunamadı
          </h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setExpanded(e => !e)}>
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </Button>
        </div>
        <p className="text-xs md:text-sm text-orange-700/90 dark:text-orange-300/80 mb-3">
          Bu kayıtların PDF'i diskte yok (silinmiş veya adı değişmiş). Doğrusu yüklendiyse eskisini silebilirsiniz.
          {replacedRecords.length > 0 && (
            <span className="font-semibold text-emerald-700 dark:text-emerald-400"> {replacedRecords.length} tanesinin yeni adıyla kaydı sistemde var.</span>
          )}
        </p>

        {expanded && (
          <>
            <div className="flex justify-end gap-2 mb-2 flex-wrap">
              {replacedRecords.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-300"
                  disabled={busy}
                  onClick={() => setConfirmIds(replacedRecords.map(r => r.id))}
                >
                  <Trash2 className="w-4 h-4 mr-1" />
                  Yenisi Sistemde Olanları Sil ({replacedRecords.length})
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="border-orange-300 text-orange-700 hover:bg-orange-100 dark:border-orange-500/40 dark:text-orange-300"
                disabled={busy}
                onClick={() => setConfirmIds(records.map(r => r.id))}
              >
                {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Trash2 className="w-4 h-4 mr-1" />}
                Tümünü Sil ({records.length})
              </Button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {[...records].sort((a, b) => Number(!!b.replaced_by) - Number(!!a.replaced_by)).map((r) => (
                <div key={r.id} className="bg-card rounded-lg px-3 py-2 border border-orange-200 dark:border-orange-500/30 flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-foreground truncate" title={r.file_name}>{r.file_name}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {r.branch_name || '-'}{r.company_name ? ` • ${r.company_name}` : ''}
                    </div>
                    <div className="text-[11px] text-muted-foreground/80 truncate font-mono" title={r.folder_path || 'Klasör bilgisi yok'}>
                      📁 {r.folder_path || 'Klasör bilgisi yok'}
                    </div>
                    {r.replaced_by && (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 truncate" title={r.replaced_by.file_name}>
                        ✓ {r.replaced_by.match_type === 'renamed' ? 'Yeni adıyla sistemde var' : 'Aynı numaralı kayıt sistemde var'}: {r.replaced_by.file_name}
                      </div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
                    disabled={busy}
                    title="Sil"
                    onClick={() => setConfirmIds([r.id])}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>

      <AlertDialog open={!!confirmIds} onOpenChange={(open) => { if (!open) setConfirmIds(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmCount} kayıt silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              Bu kayıtların PDF dosyası diskte bulunmuyor. Silme işlemi geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => { e.preventDefault(); remove(confirmIds || []); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}