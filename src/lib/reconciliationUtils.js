import { parseTurkishNumber } from '@/lib/utils';

export const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export const foldTr = (value) => String(value || '').toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U');

export const toAmount = (value) => parseTurkishNumber(value ?? 0);

export const currentPeriod = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit',
}).format(new Date());

export const periodLabel = (period) => {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(period || '');
};

// Çeşitli dönem biçimlerini (2026-10, 10.2026, Ekim 2026, 01.10.2026) YYYY-MM'ye çevirir.
export function toPeriod(raw) {
  const text = String(raw || '').trim();
  const iso = text.match(/(\d{4})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${String(iso[2]).padStart(2, '0')}`;
  const full = text.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (full) return `${full[3]}-${String(full[2]).padStart(2, '0')}`;
  const monthYear = text.match(/(\d{1,2})[./-](\d{4})/);
  if (monthYear) return `${monthYear[2]}-${String(monthYear[1]).padStart(2, '0')}`;
  const year = text.match(/20\d{2}/);
  const monthIndex = MONTHS.findIndex(m => foldTr(text).includes(foldTr(m)));
  if (year && monthIndex >= 0) return `${year[0]}-${String(monthIndex + 1).padStart(2, '0')}`;
  return null;
}

export function toIsoDate(raw) {
  const text = String(raw || '');
  const tr = text.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (tr) return `${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}`;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
}

// Banka açıklaması veya belge metninden şirket adını bulur.
export function matchCompanyByName(text, companies) {
  const up = foldTr(text);
  if (!up) return null;
  const named = (companies || []).filter(c => c.name);
  const full = named.find(c => up.includes(foldTr(c.name)));
  if (full) return full;
  for (const company of named) {
    const first = foldTr(company.name).split(/[^A-Z0-9]+/)[0] || '';
    if (first.length >= 4 && up.includes(first)) return company;
  }
  return null;
}