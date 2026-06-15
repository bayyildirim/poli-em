import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const wait = (ms) => new Promise(r => setTimeout(r, ms));

// Seçili kayıtların PDF dosyalarını tek tek indirir
export default function BulkDownloadButton({ records }) {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    const withFiles = records.filter(r => r.file_url);
    if (withFiles.length === 0) {
      toast.error('Seçili kayıtlarda indirilebilir PDF yok');
      return;
    }
    setDownloading(true);
    let done = 0;
    try {
      for (const rec of withFiles) {
        try {
          const res = await fetch(rec.file_url);
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = rec.file_name || `policy-${rec.id}.pdf`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          done++;
          await wait(400);
        } catch {
          // tek dosya hatası tüm işlemi durdurmasın
        }
      }
      toast.success(`${done}/${withFiles.length} PDF indirildi`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleDownload}
      disabled={downloading}
      className="gap-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
    >
      {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
      {downloading ? 'İndiriliyor...' : `PDF İndir (${records.length})`}
    </Button>
  );
}