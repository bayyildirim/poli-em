import React, { useState } from 'react';
import { AlertOctagon, Eye, ChevronDown, ChevronRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/**
 * Poliçe yerine "Bilgilendirme Metni" olan kayıtları dashboard'da acil uyarı olarak listeler.
 * Bu belgeler poliçe değildir; incelenip silinmeleri gerekir.
 */
export default function BilgilendirmeMetniAlert({ records, onView }) {
  const [expanded, setExpanded] = useState(true);

  const bilgilendirmeRecords = (records || []).filter(
    r => r.extracted_data?._is_bilgilendirme
  );

  if (bilgilendirmeRecords.length === 0) return null;

  return (
    <Card className="border-2 border-red-400 dark:border-red-500/50 bg-red-50/60 dark:bg-red-500/10 shadow-sm">
      <CardContent className="p-4 md:p-5">
        <div className="flex items-center gap-2 mb-1">
          <AlertOctagon className="w-5 h-5 text-red-600 shrink-0 animate-pulse" />
          <h2 className="text-sm md:text-base font-bold text-red-700 dark:text-red-400 flex-1">
            ACİL: {bilgilendirmeRecords.length} Kayıt Poliçe Değil — Bilgilendirme Metni
          </h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setExpanded(e => !e)}>
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </Button>
        </div>
        <p className="text-xs md:text-sm text-red-600/80 dark:text-red-300/80 mb-3">
          Aşağıdaki belgeler poliçe değil, "Bilgilendirme Metni" olarak sisteme girmiş. İnceleyip silmeniz önerilir.
        </p>
        {expanded && (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {bilgilendirmeRecords.map((r) => (
              <div key={r.id} className="bg-card rounded-lg px-3 py-2 border border-red-200 dark:border-red-500/30 flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-foreground truncate" title={r.file_name}>{r.file_name}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {r.branch_name} • {r.company_name || '-'}
                    {r.extracted_data?.description && <span className="ml-1">• {r.extracted_data.description}</span>}
                  </div>
                  <div className="text-[11px] text-muted-foreground/80 truncate font-mono" title={r.folder_path || 'Klasör bilgisi yok'}>
                    📁 {r.folder_path || 'Klasör bilgisi yok'}
                  </div>
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onView(r)} title="Görüntüle">
                  <Eye className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}