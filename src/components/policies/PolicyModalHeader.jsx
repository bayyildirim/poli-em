import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { FileText, ExternalLink, Star, Pencil, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export default function PolicyModalHeader({ record, isTemplateMode, onOpenRename, onAutoRegenerate, onClose }) {
  return (
    <DialogHeader className="pr-8">
      <DialogTitle className="flex items-center gap-2 flex-wrap text-base md:text-lg">
        <FileText className="w-5 h-5 text-primary shrink-0" />
        <span>{isTemplateMode ? 'Şablon Detayı' : 'Poliçe Detayı'}</span>
        {isTemplateMode && (
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="bg-amber-100 text-amber-700 gap-1 border-amber-200">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Referans Şablon {record.template_number ? `(${record.template_number})` : ''}
            </Badge>
            <Button 
              variant="ghost" 
              size="icon" 
              className="h-6 w-6 text-amber-700 hover:text-amber-800 hover:bg-amber-100/50 -ml-1"
              onClick={onOpenRename}
              title="Şablon Numarasını Değiştir"
            >
              <Pencil className="w-3 h-3" />
            </Button>
            <Button 
              variant="ghost" 
              size="icon" 
              className="h-6 w-6 text-amber-700 hover:text-amber-800 hover:bg-amber-100/50 -ml-1"
              onClick={onAutoRegenerate}
              title="Şablon Numarasını Otomatik Yeniden Belirle"
            >
              <RefreshCw className="w-3 h-3" />
            </Button>
          </div>
        )}
      </DialogTitle>
    </DialogHeader>
  );
}

export function PolicyModalPdfPanel({ pdfUrl, pdfSearchText, setPdfSearchText, pdfSearchKey, onClose }) {
  const isMobile = typeof window !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  
  const pdfViewerUrl = pdfUrl
    ? (isMobile 
        ? `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(pdfUrl)}`
        : pdfUrl)
    : '';

  return (
    <div className="flex-1 min-w-0 h-[60vh] md:h-full relative flex flex-col overflow-hidden">
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground shrink-0">
        <div className="flex items-center justify-between">
          <span>Sağdaki maddelere tıklayarak PDF'te arama yapabilirsiniz.</span>
          <div className="flex items-center gap-2">
            <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap">
              <ExternalLink className="w-3.5 h-3.5" /> Yeni sekmede aç
            </a>
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onClose}>
              PDF'yi kapat
            </Button>
          </div>
        </div>
        <div className="flex gap-2">
          <input
            value={pdfSearchText}
            onChange={(e) => setPdfSearchText(e.target.value)}
            placeholder="PDF içinde ara..."
            className="h-8 bg-background text-sm flex-1 px-3 py-1 rounded-md border border-input"
            onKeyDown={(e) => { if (e.key === 'Enter' && pdfSearchText.trim()) setPdfSearchText(prev => prev + 1); }}
          />
          <Button type="button" size="sm" className="h-8 px-4 text-xs" onClick={() => { if (pdfSearchText.trim()) setPdfSearchText(prev => prev + 1); }}>
            Ara
          </Button>
        </div>
      </div>
      <div className="flex-1 min-h-0 mt-2 overflow-hidden">
        <iframe
          src={pdfSearchText.trim() && pdfSearchKey > 0
            ? (isMobile 
                ? `${pdfViewerUrl}#search=${encodeURIComponent(pdfSearchText.trim())}&phrase=true&highlightAll=true`
                : `${pdfViewerUrl}#search=${encodeURIComponent(pdfSearchText.trim())}`)
            : (isMobile ? `${pdfViewerUrl}#zoom=page-width` : `${pdfViewerUrl}#view=FitH`)}
          className="w-full h-full rounded-lg border border-border bg-white"
          title="Poliçe PDF"
        />
      </div>
    </div>
  );
}