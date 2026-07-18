import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

// CSV hücresi güvenli hale getir (virgül, tırnak, yeni satır)
const csvCell = (val) => {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

// Filtrelenmiş poliçe kayıtlarını tablodaki sütunlarla Excel (CSV) olarak indirir
export default function ExcelExportButton({ records, rowNumberMap, getPrimTRY, formatDateTR }) {
  const [exporting, setExporting] = useState(false);

  const handleExport = () => {
    if (!records || records.length === 0) {
      toast.error('Dışa aktarılacak kayıt yok');
      return;
    }
    setExporting(true);
    try {
      const headers = [
        'No', 'Dosya', 'Şube', 'Sigortalı', 'Poliçe No', 'Şirket', 'Ana Tür',
        'Belge', 'Zeyil', 'Tanzim Tarihi', 'Başlangıç Tarihi', 'Plaka',
        'Açıklama', 'Prim (TL)', 'Durum',
      ];

      const rows = records.map(r => {
        const ed = r.extracted_data || {};
        const folderName = r.folder_path ? r.folder_path.split(/[/\\]/).filter(Boolean).pop() : '';
        return [
          rowNumberMap?.[r.id] ?? '',
          r.file_name || '',
          r.branch_name || '',
          ed.adi_soyadi || ed.sigortali_adi || ed.ad_soyad || '',
          ed.police_no || ed.policeno || ed.yenileme_no || '',
          r.company_name || '',
          r.policy_type_name || '',
          r.document_type || '',
          r.zeyil_type || '',
          ed.tanzim_tarihi || ed.duzenleme_tarihi || ed['düzenleme_tarihi'] || '',
          ed.baslangic_tarihi || ed['başlangıç_tarihi'] || '',
          ed.plaka || ed.arac_plaka || '',
          ed.description || '',
          getPrimTRY ? getPrimTRY(r) : '',
          r.extraction_status || '',
        ];
      });

      const csvContent = '\uFEFF' + [headers, ...rows]
        .map(row => row.map(csvCell).join(';'))
        .join('\r\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
      a.href = url;
      a.download = `policeler-${dateStr}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${records.length} kayıt Excel'e aktarıldı`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleExport}
      disabled={exporting}
      className="gap-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
    >
      {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
      Excel'e Aktar
    </Button>
  );
}