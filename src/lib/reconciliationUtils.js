import { parseTurkishNumber } from '@/lib/utils';

export const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export const foldTr = (value) => String(value || '')
  .normalize('NFC')
  .toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

export const toAmount = (value) => parseTurkishNumber(value ?? 0);

export const currentPeriod = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit',
}).format(new Date());

export const periodLabel = (period) => {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(period || '');
};

// Verilen YYYY-MM döneminin 1 sonraki ayını döner (komisyon ödemesi 1 sonraki ay tahsil edilir).
export const nextPeriod = (period) => {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return period;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month === 12) return `${year + 1}-01`;
  return `${year}-${String(month + 1).padStart(2, '0')}`;
};

// Banka tahsilat ayından (YYYY-MM) ait olduğu komisyon ayını (1 önceki ay) döner.
export const prevPeriod = (period) => {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return period;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, '0')}`;
};

// Türkiye Sigorta komisyon ödemesini 1 sonraki ay değil, aynı ay içinde yapar.
export const isSameMonthPayer = (companyName) => {
  const f = foldTr(companyName || '');
  return f.includes('TURKIYE');
};

// Verilen komisyon döneminin (YYYY-MM) şirket bazında banka tahsilat ayını döner.
export const bankPeriodForCommission = (commissionPeriod, companyName) => (
  isSameMonthPayer(companyName) ? commissionPeriod : nextPeriod(commissionPeriod)
);

// Verilen banka tahsilat ayından (YYYY-MM) şirket bazında ait olduğu komisyon ayını döner.
export const commissionPeriodForBank = (bankPeriod, companyName) => (
  isSameMonthPayer(companyName) ? bankPeriod : prevPeriod(bankPeriod)
);

// Komisyon gider belgesi satırının "Ek Komisyon / Ödül Komisyonu" olup olmadığını tespit eder.
export const isExtraCommissionRow = (row) => {
  if (!row) return false;
  const b = foldTr(row.brans || '');
  const n = foldTr(row.note || '');
  return b.includes('EK KOM') || n.includes('EK KOM')
    || b.includes('EKKOM') || n.includes('EKKOM')
    || b.includes('ODUL') || n.includes('ODUL')
    || /\bEK\b/.test(b) || /\bEK\b/.test(n);
};

// Çeşitli dönem biçimlerini (2026-10, 10.2026, Ekim 2026, 01.10.2026) YYYY-MM'ye çevirir.
export function toPeriod(raw) {
  const text = String(raw || '').trim();
  const compact = text.match(/\b(20\d{2})(0[1-9]|1[0-2])\b/);
  if (compact) return `${compact[1]}-${compact[2]}`;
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
  const up = foldTr(text).trim();
  if (!up) return null;
  const isLifeOrPension = up.includes('YASAM') || up.includes('EMEKLILIK') || up.includes('HAYAT');
  const named = (companies || []).filter(c => {
    if (!c.name) return false;
    const cf = foldTr(c.name);
    const compIsLife = cf.includes('YASAM') || cf.includes('EMEKLILIK') || cf.includes('HAYAT');
    if (isLifeOrPension !== compIsLife) return false;
    return true;
  });
  const sortedByLen = [...named].sort((a, b) => foldTr(b.name).length - foldTr(a.name).length);
  const full = sortedByLen.find(c => up.includes(foldTr(c.name)));
  if (full) return full;
  const tokens = up.split(/[^A-Z0-9]+/).filter(Boolean);
  const byCode = named.find(c => c.code && (foldTr(c.code) === up || tokens.includes(foldTr(c.code))));
  if (byCode) return byCode;
  for (const company of named) {
    const first = foldTr(company.name).split(/[^A-Z0-9]+/)[0] || '';
    if (first.length >= 3 && up.includes(first)) return company;
    if (up.length >= 2 && first.startsWith(up)) return company;
  }
  return null;
}

const GENERIC_FOLDER_WORDS = [
  'KOMISYON', 'BELGE', 'BELGELER', 'BELGELERI', 'GIDER', 'AYLIK',
  'MUTABAKAT', 'PROGRAM', 'BANKA', 'LISTE', 'LISTESI', 'EVRAK', 'DOSYA', 'AY',
];

// Yüklenen klasör yolundan ve dosya adından dönem (YYYY-MM) ve şirket bilgisini çıkarır.
export function parseFolderMetadata(folderPath, fileName, companies, fallbackPeriod) {
  const rawPath = String(folderPath || '').replace(/\\/g, '/').trim();
  const segments = rawPath.split('/').map(s => s.trim()).filter(Boolean);
  const dirSegments = segments.length > 0 && segments[segments.length - 1] === fileName
    ? segments.slice(0, -1)
    : segments;
  const baseFileName = String(fileName || '').replace(/\.[^.]+$/, '').trim();
  // Dosya adı ve en alt klasör her zaman üst (şirket) klasöründen önceliklidir
  const periodSearchSegments = [baseFileName, ...[...dirSegments].reverse()].filter(Boolean);

  const fallbackYear = (String(fallbackPeriod || '').match(/^(\d{4})/) || [])[1]
    || String(new Date().getFullYear());

  let detectedYear = null;
  let detectedMonth = null;

  for (const seg of periodSearchSegments) {
    const ym = seg.match(/(20\d{2})[._\-\s/]+(0?[1-9]|1[0-2])\b/);
    if (ym) {
      detectedYear = ym[1];
      detectedMonth = Number(ym[2]);
      break;
    }
    const my = seg.match(/\b(0?[1-9]|1[0-2])[._\-\s/]+(20\d{2})/);
    if (my) {
      detectedMonth = Number(my[1]);
      detectedYear = my[2];
      break;
    }
  }

  // 1. Önce açık ay isimlerini (OCAK, ŞUBAT vb.) ara (12-ORIENT gibi sıra numaralı şirket klasörleriyle karışmaması için)
  for (const seg of periodSearchSegments) {
    if (!detectedYear) {
      const y = seg.match(/\b(20\d{2})\b/);
      if (y) detectedYear = y[1];
    }
    if (!detectedMonth) {
      const upSeg = foldTr(seg);
      const mIdx = MONTHS.findIndex(m => upSeg.includes(foldTr(m)));
      if (mIdx >= 0) {
        detectedMonth = mIdx + 1;
      }
    }
  }

  // 2. Ay adı bulunamadıysa sadece tek başına ay numarası ("02", "2. AY") veya dosya adındaki "02-..." kalıbına bak
  if (!detectedMonth) {
    for (const seg of periodSearchSegments) {
      const isFileNameSeg = seg === baseFileName;
      const onlyNum = seg.match(/^(0?[1-9]|1[0-2])(?:\s*[._-]?\s*AY)?$/i)
        || (isFileNameSeg && !matchCompanyByName(seg, companies) && seg.match(/^(0?[1-9]|1[0-2])[._\-\s]+[A-ZÇĞİÖŞÜa-zçğıöşü]/));
      if (onlyNum) {
        detectedMonth = Number(onlyNum[1]);
        break;
      }
    }
  }

  const period = detectedMonth
    ? `${detectedYear || fallbackYear}-${String(detectedMonth).padStart(2, '0')}`
    : null;

  let matchedCompany = null;
  let folderCompanyName = null;

  const reversedDirs = [...dirSegments].reverse();
  for (const seg of reversedDirs) {
    const found = matchCompanyByName(seg, companies);
    if (found) {
      matchedCompany = found;
      break;
    }
  }

  if (!matchedCompany) {
    for (const seg of reversedDirs) {
      let cleaned = seg;
      MONTHS.forEach(m => {
        const re = new RegExp(m, 'gi');
        cleaned = cleaned.replace(re, ' ');
        const foldedM = foldTr(m);
        cleaned = cleaned.replace(new RegExp(foldedM, 'gi'), ' ');
      });
      cleaned = cleaned
        .replace(/\b20\d{2}\b/g, ' ')
        .replace(/\b(0?[1-9]|1[0-2])\b/g, ' ')
        .replace(/[._\-/()+]+/g, ' ')
        .trim();

      const words = cleaned.split(/\s+/).filter(w => {
        const fw = foldTr(w);
        return fw.length >= 2 && !GENERIC_FOLDER_WORDS.includes(fw);
      });

      if (words.length > 0) {
        const candidate = words.join(' ');
        const found = matchCompanyByName(candidate, companies);
        if (found) {
          matchedCompany = found;
        } else {
          folderCompanyName = candidate;
        }
        break;
      }
    }
  }

  return {
    period,
    company_id: matchedCompany?.id || null,
    company_name: matchedCompany?.name || folderCompanyName || null,
  };
}