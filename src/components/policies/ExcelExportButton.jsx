import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

// HTML özel karakterlerini kaçır (Excel HTML tablosu için)
const esc = (val) => {
  const s = val === null || val === undefined ? '' : String(val);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
};

// Filtrelenmiş poliçe kayıtlarını tablodaki sütunlarla gerçek Excel (.xls) tablosu olarak indirir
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
          String(ed.sigortali_adi || ed.adi_soyadi || ed.ad_soyad || '').toLocaleUpperCase('tr-TR'),
(() => {
            const pno = String(ed.police_no || ed.policeno || ed.yenileme_no || '').toLocaleUpperCase('tr-TR');
            // İlk kısmı koru (harf öneki + numara), sonraki -0-0 gibi ekleri kaldır
            const parts = pno.split('-');
            return parts.length > 2 ? parts.slice(0, 2).join('-') : pno;
          })(),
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

      const headerHtml = `<tr>${headers.map(h =>
        `<th style="background:#1e40af;color:#fff;font-weight:bold;border:1px solid #94a3b8;padding:4px 8px;text-align:left;">${esc(h)}</th>`
      ).join('')}</tr>`;

      const bodyHtml = rows.map(row =>
        `<tr>${row.map(cell =>
          `<td style="border:1px solid #cbd5e1;padding:3px 8px;mso-number-format:'\\@';">${esc(cell)}</td>`
        ).join('')}</tr>`
      ).join('');

      const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"/><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Poliçeler</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head>
<body><table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11px;">${headerHtml}${bodyHtml}</table></body></html>`;

      const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
      a.href = url;
      a.download = `policeler-${dateStr}.xls`;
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