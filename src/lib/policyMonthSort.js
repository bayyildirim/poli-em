import { folderMonth, MONTHS_TR } from './folderMonth';

// Kaydın hangi aya ait olduğunu KLASÖR adından belirler (KASIM, ARALIK...), yılı klasör yolundan alır.
// Klasör bilgisi yoksa tanzim tarihine düşer.
// Dönen değer: YYYYMM (örn. 202612) — büyük olan daha yeni aydır.
export function getRecordMonthKey(record) {
  const data = record?.extracted_data || {};
  const tanzimStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || '';
  const tanzimMatch = String(tanzimStr).match(/^(\d{4})-(\d{2})/);

  const folderName = record?.folder_path ? folderMonth(record.folder_path, record.file_name) : '';
  const monthIdx = MONTHS_TR.indexOf(String(folderName || '').toLocaleUpperCase('tr-TR'));

  if (monthIdx >= 0) {
    const years = String(record.folder_path || '').match(/20\d{2}/g);
    let year = years ? Number(years[years.length - 1]) : null;
    if (!year && tanzimMatch) year = Number(tanzimMatch[1]);
    if (!year && record.created_date) {
      const d = new Date(record.created_date);
      if (!isNaN(d.getTime())) year = d.getFullYear();
    }
    if (year) return year * 100 + (monthIdx + 1);
  }

  if (tanzimMatch) return Number(tanzimMatch[1]) * 100 + Number(tanzimMatch[2]);
  return 0;
}