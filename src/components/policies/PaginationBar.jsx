import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export default function PaginationBar({ currentPage, totalPages, totalCount, startIndex, endIndex, onPageChange }) {
  if (totalPages <= 1) return null;
  return (
    <div className="policy-pagination flex items-center justify-between px-4 py-3 border-t border-border/50 bg-muted/10">
      <div className="text-xs text-muted-foreground">
        Toplam <span className="font-medium text-foreground">{totalCount}</span> kayıttan{' '}
        <span className="font-medium text-foreground">{startIndex + 1}-{Math.min(endIndex, totalCount)}</span> arası
      </div>
      <div className="policy-pagination-controls flex items-center gap-1">
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(1)} disabled={currentPage === 1}><ChevronsLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(p => Math.max(1, p - 1))} disabled={currentPage === 1}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="policy-pagination-current hidden" aria-live="polite">{currentPage} / {totalPages}</span>
        <div className="policy-pagination-pages flex items-center gap-1 mx-2">
          {(() => {
            let start = Math.max(1, currentPage - 2);
            let end = Math.min(totalPages, start + 4);
            if (end - start < 4) start = Math.max(1, end - 4);
            return Array.from({ length: end - start + 1 }, (_, i) => start + i).map(i => (
              <Button key={i} variant={currentPage === i ? 'default' : 'outline'} size="icon" className={`h-8 w-8 text-xs ${currentPage === i ? '' : 'text-muted-foreground'}`} onClick={() => onPageChange(i)}>{i}</Button>
            ));
          })()}
        </div>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(totalPages)} disabled={currentPage === totalPages}><ChevronsRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}