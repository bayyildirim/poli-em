import { AlertCircle, Loader2 } from 'lucide-react';
import { isReadVolumeError } from '@/components/data/policyCacheData';

export default function PolicyReadStatus({ error, isFetching, hasRecords }) {
  if (!error && !isFetching) return null;
  return (
    <div role={error ? 'alert' : 'status'} className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground">
      {error ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />}
      <div>
        {error ? (
          <>
            <p>{isReadVolumeError(error) ? 'Okuma hacmi sınırına ulaşıldı. Aynı istek art arda otomatik tekrarlanmıyor; kota için Base44 destek ekibiyle iletişime geçin.' : 'Güncel kayıtlar alınamadı. Bağlantınızı kontrol edip Yenile ile tekrar deneyin.'}</p>
            <p className="mt-1 text-muted-foreground">{hasRecords ? 'Son alınan kayıtlar gösteriliyor; son değişiklikler henüz yansımamış olabilir.' : 'Kayıtlar yüklenemedi; bu, kayıtlarınızın silindiği anlamına gelmez.'}</p>
          </>
        ) : hasRecords ? 'Değişen kayıtlar kontrol ediliyor…' : 'Poliçeler yükleniyor…'}
      </div>
    </div>
  );
}