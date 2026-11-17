import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import * as XLSX from 'npm:xlsx@0.18.5';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const GENERIC_FOLDER_WORDS = [
  'KOMISYON', 'BELGE', 'BELGELER', 'BELGELERI', 'GIDER', 'AYLIK',
  'MUTABAKAT', 'PROGRAM', 'BANKA', 'LISTE', 'LISTESI', 'EVRAK', 'DOSYA', 'AY',
];

const COMMISSION_ROW_SCHEMA = {
  type: 'object',
  properties: {
    company_name: { type: 'string', description: 'Belgeyi düzenleyen SİGORTA ŞİRKETİNİN adı (örn: Aksigorta, Anadolu Sigorta, Allianz, Türkiye Sigorta). DİKKAT: "TSY SİGORTA" acentenin kendi adıdır, "SETBAŞI" ise acentenin vergi dairesidir; sigorta şirketi olarak kesinlikle TSY SİGORTA veya SETBAŞI yazma.' },
    sube: { type: 'string', description: 'Şube kodu veya adı (varsa, örn: 6)' },
    kaynak: { type: 'string', description: 'Kaynak kodu (varsa, örn: 4)' },
    acente: { type: 'string', description: 'Acente kodu (varsa, örn: 16152)' },
    adi: { type: 'string', description: 'Acente / unvan adı (varsa)' },
    brans: { type: 'string', description: 'Branş / ürün adı (örn: KARA ARAÇLARI, YANGIN DOĞAL, HASTALIK/SAĞLIK). Kesinlikle birden fazla branşı tek satırda birleştirme!' },
    commission_amount: { type: 'string', description: 'Belgede net komisyon sütunu ayrıca yazıyorsa o tutar (TL). Sadece İstihsal ve İptal sütunları varsa burayı BOŞ bırak.' },
    istihsal: { type: 'string', description: 'Bu satırın İstihsal/üretim komisyonu tutarı (TL).' },
    iptal: { type: 'string', description: 'Bu satırın İptal komisyonu tutarı (TL).' },
    period: { type: 'string', description: 'Belgenin dönemi (YYYY-MM veya AA/YYYY)' },
    note: { type: 'string', description: 'Varsa satır açıklaması' },
  },
};

const COMMISSION_PDF_SCHEMA = {
  type: 'object',
  properties: {
    headers: {
      type: 'object',
      properties: {
        document_title: { type: 'string', description: 'Belge başlığı (örn: KOMİSYON GİDER BELGESİ LİSTESİ veya SİGORTA KOMİSYON GİDER BELGESİ)' },
        document_date: { type: 'string', description: 'Belge / rapor tarihi (örn: 15/05/2026)' },
        period_text: { type: 'string', description: 'Belge dönemi (örn: 01/2026)' },
        agency_code: { type: 'string', description: 'Acente kodu (örn: 16152)' },
        agency_name: { type: 'string', description: 'Acente unvanı (örn: TSY SİGORTA ARA.HİZ.LTD.ŞTİ.)' },
        company_name: { type: 'string', description: 'Belgeyi düzenleyen sigorta şirketi adı (TSY SİGORTA ve SETBAŞI vergi dairesi hariç; logodaki veya alt bilgideki sigorta şirketi adını yaz)' },
      },
    },
    rows: {
      type: 'array',
      description: 'Belgedeki tablonun TÜM satırları. Her bir branş satırını ayrı bir eleman olarak çıkar, kesinlikle tek satırda birleştirme. TOPLAM satırını dahil etme.',
      items: COMMISSION_ROW_SCHEMA,
    },
  },
  required: ['rows'],
};

const BANK_SCHEMA = {
  type: 'object',
  properties: {
    date: { type: 'string', description: 'Hareket tarihi (GG.AA.YYYY)' },
    description: { type: 'string', description: 'Hareket açıklaması' },
    amount: { type: 'string', description: 'Tutar; hesaba giren pozitif, hesaptan çıkan negatif, örn: -1.250,50' },
  },
};

const foldTr = (value) => String(value || '')
  .normalize('NFC')
  .toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

// Klasör adı yalnızca ay adıysa (NİSAN, EKİM, HAZİRAN...) şirket adı olarak kullanılmamalı
const isMonthOnlyName = (value) => {
  const folded = foldTr(value).replace(/[^A-Z0-9]/g, '');
  if (!folded) return false;
  return MONTHS.some(m => foldTr(m).replace(/[^A-Z0-9]/g, '') === folded);
};

function toAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let text = String(value ?? '').replace(/\s/g, '').replace(/[^\d.,-]/g, '');
  if (!text) return 0;
  const lastSepIdx = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
  if (lastSepIdx > -1) {
    const decimals = text.length - lastSepIdx - 1;
    if (decimals === 3 && text.replace(/[^\d]/g, '').length > 3) {
      text = text.replace(/[.,]/g, '');
    } else {
      const intPart = text.slice(0, lastSepIdx).replace(/[.,]/g, '');
      const decPart = text.slice(lastSepIdx + 1).replace(/[.,]/g, '');
      text = `${intPart}.${decPart}`;
    }
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toPeriod(raw) {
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

function toIsoDate(raw) {
  const text = String(raw || '');
  const tr = text.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (tr) return `${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}`;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
}

const AGENCY_CODE_COMPANY_HINTS = {
  '930316101': 'NEOVA',
  '0316101': 'NEOVA',
  '6000997': 'TURKIYE',
  '106635': 'TURKIYE',
  '500423': 'ANKARA',
  '2412': 'HDI',
  '0316074': 'REFERANS',
  '802067': 'DOGA',
  '016148': 'KORU',
  '016069': 'ANA SIGORTA',
  '2200360': 'CORPUS',
  '83239': 'ZURICH',
  '216089': 'MAGDEBURGER',
  '010709': 'SEKER',
  '7458': 'RAY',
  '500188': 'QUICK',
  '401378': 'HEPIYI',
  '326301': 'ANADOLU',
  '16035': 'ALLIANZ',
  '16340': 'ALLIANZ',
  '16152': 'AKSIGORTA',
  '103100562': 'ORIENT',
};

function isOwnOrNonCommissionTx(text) {
  const f = foldTr(text || '');
  return f.includes('TSY SIGORTA')
    || f.includes('SELIM YILDIRIM')
    || f.includes('KREDI KULLANDIRIM')
    || f.includes('ARAC SATIS BEDELI');
}

function matchCompanyByAgencyCode(codeRaw, companies) {
  const digits = String(codeRaw || '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  const hint = AGENCY_CODE_COMPANY_HINTS[digits];
  if (!hint) return null;
  return matchCompanyByName(hint, companies);
}

function matchCompanyByName(text, companies) {
  const up = foldTr(text).trim();
  if (!up || up === 'BELIRTILMEMIS' || up === 'TANIMSIZ' || up === 'NULL' || up === 'N/A' || up === 'SETBASI') return null;
  const isLifeOrPension = up.includes('YASAM') || up.includes('EMEKLILIK') || up.includes('HAYAT');
  const named = (companies || []).filter(c => {
    if (!c.name) return false;
    const compFold = foldTr(c.name);
    const compIsLife = compFold.includes('YASAM') || compFold.includes('EMEKLILIK') || compFold.includes('HAYAT');
    if (isLifeOrPension !== compIsLife) return false;
    return true;
  });
  const tokens = up.split(/[^A-Z0-9]+/).filter(Boolean);
  for (const tok of tokens) {
    if (/^\d{4,}$/.test(tok) && AGENCY_CODE_COMPANY_HINTS[tok]) {
      const hint = AGENCY_CODE_COMPANY_HINTS[tok];
      const byHint = named.find(c => foldTr(c.name).startsWith(hint));
      if (byHint) return byHint;
    }
  }
  const sortedByLen = [...named].sort((a, b) => foldTr(b.name).length - foldTr(a.name).length);
  const full = sortedByLen.find(c => up.includes(foldTr(c.name)));
  if (full) return full;
  const byCode = named.find(c => {
    if (!c.code) return false;
    const code = foldTr(c.code);
    if (code === 'ANA' && /\bANA\s+SIGORTA\b/.test(up)) return false;
    return code === up || (tokens.length <= 2 && tokens.includes(code));
  });
  if (byCode) return byCode;
  const sortedByFirst = [...named].sort((a, b) => {
    const fa = (foldTr(a.name).split(/[^A-Z0-9]+/)[0] || '').length;
    const fb = (foldTr(b.name).split(/[^A-Z0-9]+/)[0] || '').length;
    return fb - fa;
  });
  for (const company of sortedByFirst) {
    const compFold = foldTr(company.name);
    const first = compFold.split(/[^A-Z0-9]+/)[0] || '';
    if (first === 'ANA') {
      if (/\bANA\s+SIGORTA\b/.test(up) || up === 'ANA') return company;
      continue;
    }
    if (first.length >= 3 && tokens.includes(first)) return company;
    if (tokens.length === 1 && up.length >= 3 && first.startsWith(up)) return company;
  }
  return null;
}

function parseFolderMetadata(folderPath, fileName, companies, fallbackPeriod) {
  const rawPath = String(folderPath || '').replace(/\\/g, '/').trim();
  const segments = rawPath.split('/').map(s => s.trim()).filter(Boolean);
  const dirSegments = segments.length > 0 && segments[segments.length - 1] === fileName
    ? segments.slice(0, -1)
    : segments;
  const baseFileName = String(fileName || '').replace(/\.[^.]+$/, '').trim();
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
        cleaned = cleaned.replace(new RegExp(m, 'gi'), ' ');
        cleaned = cleaned.replace(new RegExp(foldTr(m), 'gi'), ' ');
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
          break;
        }
        if (isMonthOnlyName(candidate)) continue;
        folderCompanyName = candidate;
        break;
      }
    }
  }

  return {
    period,
    company: matchedCompany,
    company_id: matchedCompany?.id || null,
    company_name: matchedCompany?.name || folderCompanyName || null,
  };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const source = ['belge', 'program', 'banka'].includes(body.source) ? body.source : 'belge';
    const fallbackPeriod = String(body.period || '');
    const files = (Array.isArray(body.files) ? body.files : []).slice(0, 10);
    if (!fallbackPeriod || files.length === 0) return Response.json({ error: 'Eksik parametre' }, { status: 400 });

    const allCompanies = await base44.entities.Company.list();
    const companies = (allCompanies || []).filter(c => c.is_active !== false);
    const errors = [];
    let inserted = 0;
    let skipped = 0;

    for (const file of files) {
      const fileUri = String(file?.file_uri || '');
      if (!fileUri) continue;
      const fileName = String(file?.file_name || '');
      const folderPath = String(file?.folder_path || '');
      const folderMeta = parseFolderMetadata(folderPath, fileName, companies, fallbackPeriod);
      const filePeriod = folderMeta.period || file?.folder_period || fallbackPeriod;
      const folderCompany = folderMeta.company || matchCompanyByName(file?.folder_company_name || '', companies);
      const folderCompanyName = folderCompany?.name || folderMeta.company_name || file?.folder_company_name || null;
      let detectedCompany = folderCompany;
      let detectedCompanyName = folderCompanyName;

      const contentHash = file?.content_hash ? String(file.content_hash) : null;

      try {
        const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri, expires_in: 900 });
        const isPdf = fileName.toLowerCase().endsWith('.pdf');

        let fileRows = 0;
        let fileTotal = 0;
        let fileIstihsal = 0;
        let fileIptal = 0;

        if (source === 'banka') {
          const isExcelOrCsv = /\.(xls|xlsx|csv)$/i.test(fileName);
          let rawColumns = ['Tarih', 'Açıklama', 'Şirket', 'Tutar'];
          let rawTableRows = [];
          let payload = [];

          if (isExcelOrCsv) {
            const resp = await fetch(signed.signed_url, { signal: AbortSignal.timeout(20000) });
            const ab = await resp.arrayBuffer();
            const wb = XLSX.read(new Uint8Array(ab), { type: 'array', cellDates: false });
            const sheet = wb.Sheets[wb.SheetNames[0]];
            const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }) || [];
            const nonEmpty = grid
              .map(r => (Array.isArray(r) ? r.map(c => String(c ?? '').trim()) : []))
              .filter(r => r.some(c => c !== ''));

            let headerIdx = nonEmpty.findIndex(r => {
              const filledCount = r.filter(c => c !== '').length;
              if (filledCount < 3) return false;
              const joined = foldTr(r.join(' '));
              return joined.includes('TARIH') && (joined.includes('TUTAR') || joined.includes('ACIKLAMA') || joined.includes('BAKIYE') || joined.includes('HAREKET'));
            });
            if (headerIdx < 0) {
              headerIdx = nonEmpty.findIndex(r => r.filter(c => c !== '').length >= 3);
            }
            if (headerIdx < 0) headerIdx = 0;

            const headerRow = nonEmpty[headerIdx] || [];
            const activeColIndices = [];
            headerRow.forEach((col, idx) => {
              const hasVal = col !== '' || nonEmpty.slice(headerIdx + 1).some(r => (r[idx] || '') !== '');
              if (hasVal) activeColIndices.push(idx);
            });

            rawColumns = activeColIndices.map((colIdx, i) => headerRow[colIdx] || `Sütun ${i + 1}`);
            const dataRows = nonEmpty.slice(headerIdx + 1).filter(r => {
              const filled = activeColIndices.map(idx => r[idx] || '').filter(Boolean);
              return filled.length >= 2;
            });

            const dateColPos = rawColumns.findIndex(c => foldTr(c).includes('TARIH'));
            const descColPos = rawColumns.findIndex(c => {
              const f = foldTr(c);
              return f.includes('ACIKLAMA') || f.includes('DETAY') || f.includes('ISLEM');
            });
            const amtColPos = rawColumns.findIndex(c => {
              const f = foldTr(c);
              return f.includes('TUTAR') || f.includes('MIKTAR') || (f.includes('BORC') || f.includes('ALACAK'));
            });

            rawTableRows = dataRows.map(r => {
              const obj = {};
              activeColIndices.forEach((colIdx, pos) => {
                obj[rawColumns[pos]] = r[colIdx] || '';
              });
              const descVal = descColPos >= 0 ? obj[rawColumns[descColPos]] : Object.values(obj).join(' ');
              const dateVal = dateColPos >= 0 ? obj[rawColumns[dateColPos]] : '';
              const amtVal = amtColPos >= 0 ? obj[rawColumns[amtColPos]] : '';
              const company = folderCompany || matchCompanyByName(descVal, companies);
              const isoDate = toIsoDate(dateVal);
              const amountNum = toAmount(amtVal);
              obj._date = isoDate || dateVal || '-';
              obj._desc = descVal || '-';
              obj._company = company?.name || folderCompanyName || '';
              obj._amount = amountNum;
              return obj;
            });

            payload = rawTableRows.map(r => {
              const isoDate = toIsoDate(r._date);
              const ownTx = isOwnOrNonCommissionTx(r._desc);
              const company = ownTx ? null : (folderCompany || matchCompanyByName(r._desc, companies));
              const rowPeriod = folderMeta.period || (isoDate ? isoDate.slice(0, 7) : filePeriod);
              return {
                period: rowPeriod,
                transaction_date: isoDate,
                description: String(r._desc || '').trim() || null,
                amount: r._amount,
                company_id: company?.id || null,
                company_name: ownTx ? null : (company?.name || folderCompanyName || null),
                matched: !ownTx && Boolean(company || folderCompanyName),
                ignored: ownTx,
                file_name: fileName,
              };
            }).filter(row => row.amount !== 0);
          } else if (isPdf) {
            const llmRes = await base44.asServiceRole.integrations.Core.InvokeLLM({
              model: 'gemini_3_flash',
              prompt: 'Bu banka hesap ekstresi PDF belgesinin TÜM sayfalarını tara ve hesaba GELEN (pozitif tutarlı / Gelen Para Transferi) TÜM işlemleri eksiksiz çıkar. Giden işlemleri (negatif tutarlı olanları) dahil etme. Her gelen işlemin tarihini (GG.AA.YYYY), referans kodunu, açıklamasını, gönderen bilgisini, tutarını ve bakiyesini çıkar.',
              file_urls: [signed.signed_url],
              response_json_schema: {
                type: 'object',
                properties: {
                  incoming_rows: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        date: { type: 'string' },
                        ref: { type: 'string' },
                        description: { type: 'string' },
                        sender: { type: 'string' },
                        amount: { type: 'string' },
                        balance: { type: 'string' },
                      },
                    },
                  },
                },
                required: ['incoming_rows'],
              },
            });

            const incoming = Array.isArray(llmRes?.incoming_rows) ? llmRes.incoming_rows : [];
            rawColumns = ['İşlem Tarihi', 'Referans Kodu', 'Gönderen', 'Açıklama', 'Tutar (TL)', 'Bakiye (TL)'];
            rawTableRows = [];
            payload = [];

            for (const row of incoming) {
              const isoDate = toIsoDate(row.date);
              const amt = Math.abs(toAmount(row.amount));
              if (amt <= 0) continue;
              const senderStr = String(row.sender || '').trim();
              const descStr = String(row.description || '').trim();
              const fullDesc = senderStr && !foldTr(descStr).includes(foldTr(senderStr))
                ? `${senderStr} - ${descStr}`
                : descStr || senderStr;
              const isOwnTransfer = isOwnOrNonCommissionTx(senderStr) || isOwnOrNonCommissionTx(descStr);
              const company = isOwnTransfer
                ? null
                : (folderCompany || matchCompanyByName(descStr, companies) || matchCompanyByName(senderStr, companies));

              rawTableRows.push({
                'İşlem Tarihi': row.date || isoDate || '-',
                'Referans Kodu': row.ref || '-',
                'Gönderen': senderStr || '-',
                'Açıklama': descStr || '-',
                'Tutar (TL)': row.amount || String(amt),
                'Bakiye (TL)': row.balance || '-',
                _date: isoDate || row.date || '-',
                _desc: fullDesc || '-',
                _company: company?.name || folderCompanyName || '',
                _amount: amt,
              });

              const rowPeriod = folderMeta.period || (isoDate ? isoDate.slice(0, 7) : filePeriod);
              payload.push({
                period: rowPeriod,
                transaction_date: isoDate,
                description: fullDesc || null,
                amount: amt,
                company_id: company?.id || null,
                company_name: isOwnTransfer ? null : (company?.name || folderCompanyName || null),
                matched: !isOwnTransfer && Boolean(company || folderCompanyName),
                ignored: isOwnTransfer,
                file_name: fileName,
              });
            }
          } else {
            const extracted = await base44.asServiceRole.integrations.Core.ExtractDataFromUploadedFile({
              file_url: signed.signed_url,
              json_schema: BANK_SCHEMA,
            });
            if (extracted?.status !== 'success') throw new Error(extracted?.details || 'Dosya okunamadı');
            const output = extracted.output;
            const rows = Array.isArray(output) ? output : (output && typeof output === 'object' ? [output] : []);

            payload = rows.map(row => {
              const isoDate = toIsoDate(row.date);
              const company = folderCompany || matchCompanyByName(row.description, companies);
              const rowPeriod = folderMeta.period || (isoDate ? isoDate.slice(0, 7) : filePeriod);
              return {
                period: rowPeriod,
                transaction_date: isoDate,
                description: String(row.description || '').trim() || null,
                amount: toAmount(row.amount),
                company_id: company?.id || null,
                company_name: company?.name || folderCompanyName || null,
                matched: Boolean(company || folderCompanyName),
                file_name: fileName,
              };
            }).filter(row => row.amount !== 0);

            rawTableRows = payload.map(r => ({
              Tarih: r.transaction_date || '-',
              Açıklama: r.description || '-',
              Şirket: r.company_name || 'Eşleşmedi',
              Tutar: r.amount,
            }));
          }

          // Aynı hareket başka bir dosyadan (xls/pdf) tekrar geldiyse mükerrer eklenmesin
          const bankKey = (r: any) => `${r.transaction_date || ''}|${Math.round((r.amount || 0) * 100)}`;
          const bankPeriods = [...new Set(payload.map(p => p.period).filter(Boolean))];
          const existingByKey = new Map<string, any>();
          for (const per of bankPeriods) {
            const existingRows = await base44.entities.BankTransaction.filter({ period: per });
            for (const ex of existingRows) {
              if (ex.file_name === fileName || (ex.amount || 0) <= 0) continue;
              const k = bankKey(ex);
              const prev = existingByKey.get(k);
              if (!prev || (!prev.matched && ex.matched)) existingByKey.set(k, ex);
            }
          }
          const supersededIds: string[] = [];
          const keptKeys = new Set<string>();
          const beforeDedupe = payload.length;
          payload = payload.filter(row => {
            if ((row.amount || 0) <= 0) return true;
            const k = bankKey(row);
            const ex = existingByKey.get(k);
            if (ex) {
              if (ex.matched && !row.matched) return false;
              if (!ex.matched && row.matched) {
                supersededIds.push(ex.id);
                return true;
              }
              return false;
            }
            if (keptKeys.has(k)) return false;
            keptKeys.add(k);
            return true;
          });
          for (const id of supersededIds) {
            await base44.entities.BankTransaction.delete(id).catch(() => {});
          }
          if (payload.length === 0 && beforeDedupe > 0) {
            skipped += 1;
            continue;
          }

          let knownBankName: string | null = null;
          if (fileName) {
            const existingFiles = await base44.entities.ReconciliationFile.filter({ source: 'banka', file_name: fileName });
            knownBankName = existingFiles.find(ef => ef.bank_name)?.bank_name || null;
            await base44.entities.BankTransaction.deleteMany({ file_name: fileName });
            for (const ef of existingFiles) {
              await base44.entities.ReconciliationFile.delete(ef.id);
            }
          }

          for (let i = 0; i < payload.length; i += 500) {
            const created = await base44.entities.BankTransaction.bulkCreate(payload.slice(i, i + 500));
            inserted += created.length;
            fileRows += created.length;
          }
          if (fileRows === 0 && rawTableRows.length > 0) {
            fileRows = rawTableRows.length;
          }
          const matchedIncomingTotal = payload
            .filter(row => row.matched && row.amount > 0)
            .reduce((sum, row) => sum + row.amount, 0);
          fileTotal = matchedIncomingTotal > 0
            ? Math.round(matchedIncomingTotal * 100) / 100
            : Math.round(payload.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;

          const detectedPeriods = payload.map(p => p.period).filter(Boolean);
          const effectiveBankPeriod = folderMeta.period || detectedPeriods[0] || filePeriod;

          await base44.entities.ReconciliationFile.create({
            period: effectiveBankPeriod,
            source,
            bank_name: knownBankName,
            company_id: folderCompany?.id || null,
            company_name: folderCompanyName,
            file_name: fileName,
            file_uri: fileUri,
            row_count: fileRows,
            total_amount: fileTotal,
            extracted_table: {
              columns: rawColumns,
              rows: rawTableRows,
            },
            status: 'ok',
            uploaded_by: user.email,
          });
        } else {
          let headers = {};
          let rows = [];

          if (isPdf) {
            const llmRes = await base44.asServiceRole.integrations.Core.InvokeLLM({
              prompt: `Bu komisyon belgesindeki tablonun TÜM satırlarını (her bir branş satırını ayrı bir satır olarak, kesinlikle hiçbir satırı birleştirmeden) ve belge üst bilgilerini çıkar. TOPLAM / GENEL TOPLAM satırını rows dizisine dahil etme.`,
              file_urls: [signed.signed_url],
              response_json_schema: COMMISSION_PDF_SCHEMA,
            });
            headers = llmRes?.headers || {};
            rows = Array.isArray(llmRes?.rows) ? llmRes.rows : [];
          } else {
            const extracted = await base44.asServiceRole.integrations.Core.ExtractDataFromUploadedFile({
              file_url: signed.signed_url,
              json_schema: COMMISSION_ROW_SCHEMA,
            });
            if (extracted?.status !== 'success') throw new Error(extracted?.details || 'Dosya okunamadı');
            const output = extracted.output;
            rows = Array.isArray(output) ? output : (output && typeof output === 'object' ? [output] : []);
          }

          const nonTotalRows = rows.filter(r => {
            const bransText = foldTr(r.brans || r.note || '');
            return !bransText.includes('TOPLAM');
          });
          const effectiveRows = nonTotalRows.length > 0 ? nonTotalRows : rows;

          if (!detectedCompany) {
            const sampleRow = effectiveRows[0] || {};
            const rawHeaderCompany = String(sampleRow.company_name || headers.company_name || '').trim();
            const rawFold = foldTr(rawHeaderCompany);
            const isIgnored = rawFold.includes('TSY SIGORTA')
              || rawFold === 'SETBASI'
              || rawFold === 'BELIRTILMEMIS'
              || rawFold === 'TANIMSIZ'
              || rawFold === 'NULL'
              || rawHeaderCompany === 'N/A';
            const cleanHeaderCompany = isIgnored || isMonthOnlyName(rawHeaderCompany) ? '' : rawHeaderCompany;
            detectedCompany = matchCompanyByName(cleanHeaderCompany, companies)
              || matchCompanyByAgencyCode(sampleRow.acente || headers.agency_code, companies)
              || matchCompanyByName(fileName, companies);
            detectedCompanyName = detectedCompany?.name || cleanHeaderCompany || detectedCompanyName || null;
          }

          const headerPeriod = toPeriod(headers.period_text) || toPeriod(effectiveRows[0]?.period);
          if (source === 'belge' && folderMeta.period && headerPeriod && folderMeta.period !== headerPeriod) {
            throw new Error(
              `Dosya adındaki ay (${folderMeta.period}) ile belge içindeki dönem (${headers.period_text || headerPeriod}) aynı değil`
            );
          }
          const effectiveFilePeriod = folderMeta.period || headerPeriod || filePeriod;

          const payload = effectiveRows.map(row => {
            const rawCompanyName = String(row.company_name || headers.company_name || '').trim();
            const rawFold = foldTr(rawCompanyName);
            const isIgnoredName = rawFold.includes('TSY SIGORTA')
              || rawFold === 'SETBASI'
              || rawFold === 'BELIRTILMEMIS'
              || rawFold === 'TANIMSIZ'
              || rawFold === 'NULL'
              || rawCompanyName === 'N/A';
            const cleanCompanyName = isIgnoredName ? '' : rawCompanyName;
            const usablePdfName = isMonthOnlyName(cleanCompanyName) ? '' : cleanCompanyName;
            const pdfCompany = matchCompanyByName(usablePdfName, companies);
            const company = pdfCompany
              || folderCompany
              || matchCompanyByAgencyCode(row.acente || headers.agency_code, companies)
              || matchCompanyByName(fileName, companies);
            const resolvedCompanyName = company?.name || usablePdfName || folderCompanyName || 'Tanımsız';
            const resolvedPeriod = folderMeta.period || toPeriod(row.period) || headerPeriod || effectiveFilePeriod;

            const commission = toAmount(row.commission_amount ?? row.amount);
            const istihsal = toAmount(row.istihsal ?? row.production);
            const iptal = toAmount(row.iptal ?? row.cancellation);
            const netProduction = Math.round((istihsal - iptal) * 100) / 100;
            const useNetFromIstihsal = (istihsal > 0 || iptal > 0) && (commission === 0 || (iptal > 0 && Math.abs(commission - istihsal) < 0.01));
            const finalAmount = useNetFromIstihsal ? netProduction : (commission !== 0 ? commission : netProduction);
            return {
              period: resolvedPeriod,
              source,
              company_id: company?.id || null,
              company_name: resolvedCompanyName,
              brans: row.brans ? String(row.brans).trim() : null,
              sube_kodu: row.sube ? String(row.sube).trim() : null,
              kaynak_kodu: row.kaynak ? String(row.kaynak).trim() : (headers.agency_code ? '4' : null),
              acente_kodu: (row.acente ? String(row.acente).trim() : null) || headers.agency_code || null,
              acente_adi: (row.adi ? String(row.adi).trim() : null) || headers.agency_name || null,
              istihsal,
              iptal,
              amount: finalAmount,
              note: row.note || row.brans || null,
              raw_row: row,
              file_name: fileName,
            };
          }).filter(row => row.amount !== 0 || row.istihsal !== 0 || row.iptal !== 0)
            .filter((row, _i, all) => source !== 'program'
              || !all.some(r => String(r.raw_row?.company_name || '').trim() !== '')
              || String(row.raw_row?.company_name || '').trim() !== '');

          fileTotal = Math.round(payload.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
          fileIstihsal = Math.round(payload.reduce((sum, row) => sum + (row.istihsal || 0), 0) * 100) / 100;
          fileIptal = Math.round(payload.reduce((sum, row) => sum + (row.iptal || 0), 0) * 100) / 100;
          const firstCompany = payload.find(r => r.company_id);
          // Belge kaydının şirketi: klasörde eşleşen şirket yoksa belgenin kendi satırlarındaki şirket esas alınır.
          const rowCompany = source === 'belge' ? (firstCompany || payload.find(r => r.company_name)) : null;
          const resolvedCompanyId = folderCompany?.id || rowCompany?.company_id || null;
          const resolvedCompanyNameForFile = folderCompany?.name || rowCompany?.company_name || folderCompanyName || null;

          const extractedRowsSignature = payload
            .map(r => `${foldTr(r.brans || r.note || '')}:${r.istihsal || 0}:${r.iptal || 0}:${r.amount || 0}`)
            .sort()
            .join('|');

          if (source === 'belge') {
            const periodExisting = await base44.entities.ReconciliationFile.filter({
              source: 'belge',
              period: effectiveFilePeriod,
            });
            const isSameContent = periodExisting.some(ef => {
              if (ef.status === 'failed') return false;
              if (contentHash && ef.extracted_table?.content_hash && ef.extracted_table.content_hash === contentHash) {
                return true;
              }
              const sameCompany = (resolvedCompanyId && ef.company_id === resolvedCompanyId)
                || (resolvedCompanyNameForFile && ef.company_name && foldTr(ef.company_name) === foldTr(resolvedCompanyNameForFile));
              if (!sameCompany) return false;
              if (ef.row_count !== payload.length) return false;
              if (Math.abs((Number(ef.total_amount) || 0) - fileTotal) > 0.01) return false;
              if (Math.abs((Number(ef.total_istihsal) || 0) - fileIstihsal) > 0.01) return false;
              if (Math.abs((Number(ef.total_iptal) || 0) - fileIptal) > 0.01) return false;
              const existingRows = Array.isArray(ef.extracted_table?.rows) ? ef.extracted_table.rows : [];
              if (existingRows.length === payload.length && existingRows.length > 0) {
                const existingSig = existingRows
                  .map(r => `${foldTr(r.brans || '')}:${Number(r.istihsal) || 0}:${Number(r.iptal) || 0}:${Number(r.net) || 0}`)
                  .sort()
                  .join('|');
                return existingSig === extractedRowsSignature;
              }
              return true;
            });

            if (isSameContent) {
              skipped += 1;
              continue;
            }

            // Aynı belge yeniden yüklendiğinde satırlar ikilenmesin: aynı dönem + dosya adına ait eski satırları temizle.
            // Klasör yapısı "Ay / Şirket / belge.pdf" olduğu için dosya adları tüm şirketlerde aynı olabilir;
            // bu yüzden temizlik SADECE bu belgenin şirketine ait satırlarla sınırlı tutulur.
            if (effectiveFilePeriod) {
              const belongsToSameCompany = (rec) => (resolvedCompanyId && rec.company_id === resolvedCompanyId)
                || (resolvedCompanyNameForFile && rec.company_name && foldTr(rec.company_name) === foldTr(resolvedCompanyNameForFile));
              const priorRows = await base44.entities.CommissionRecord.filter({
                source: 'belge',
                period: effectiveFilePeriod,
                file_name: fileName,
              });
              const priorIds = priorRows.filter(belongsToSameCompany).map(r => r.id);
              if (priorIds.length > 0) {
                await base44.entities.CommissionRecord.deleteMany({ id: { $in: priorIds } });
                for (const ef of periodExisting.filter(x => x.file_name === fileName && belongsToSameCompany(x))) {
                  await base44.entities.ReconciliationFile.delete(ef.id).catch(() => {});
                }
              }
            }

            const oldFailed = periodExisting.filter(ef =>
              ef.status === 'failed'
              && ef.file_name === fileName
              && ((resolvedCompanyId && ef.company_id === resolvedCompanyId)
                || (resolvedCompanyNameForFile && ef.company_name && foldTr(ef.company_name) === foldTr(resolvedCompanyNameForFile)))
            );
            for (const ef of oldFailed) {
              await base44.entities.ReconciliationFile.delete(ef.id).catch(() => {});
            }
          } else if (source === 'program' && effectiveFilePeriod) {
            await base44.entities.CommissionRecord.deleteMany({
              source: 'program',
              period: effectiveFilePeriod,
            });
            const existingProgramFiles = await base44.entities.ReconciliationFile.filter({
              source: 'program',
              period: effectiveFilePeriod,
            });
            for (const ef of existingProgramFiles) {
              await base44.entities.ReconciliationFile.delete(ef.id).catch(() => {});
            }
          }

          for (let i = 0; i < payload.length; i += 500) {
            const created = await base44.entities.CommissionRecord.bulkCreate(payload.slice(i, i + 500));
            inserted += created.length;
            fileRows += created.length;
          }

          await base44.entities.ReconciliationFile.create({
            period: effectiveFilePeriod,
            source,
            company_id: resolvedCompanyId,
            company_name: resolvedCompanyNameForFile,
            file_name: fileName,
            file_uri: fileUri,
            row_count: fileRows,
            total_amount: fileTotal,
            total_istihsal: fileIstihsal,
            total_iptal: fileIptal,
            extracted_table: {
              content_hash: contentHash,
              headers,
              columns: ['Şube', 'Kaynak', 'Acente', 'Adı', 'Branş', 'İptal', 'İstihsal', 'Net Komisyon'],
              rows: payload.map(r => ({
                sube: r.sube_kodu || '-',
                kaynak: r.kaynak_kodu || '-',
                acente: r.acente_kodu || '-',
                adi: r.acente_adi || '-',
                brans: r.brans || r.note || '-',
                iptal: r.iptal || 0,
                istihsal: r.istihsal || 0,
                net: r.amount || 0,
              })),
            },
            status: 'ok',
            uploaded_by: user.email,
          });
        }
      } catch (error) {
        const errPrefix = detectedCompanyName ? `${detectedCompanyName} - ${fileName}` : fileName;
        errors.push(`${errPrefix}: ${error.message}`);
        await base44.entities.ReconciliationFile.create({
          period: filePeriod,
          source,
          company_id: detectedCompany?.id || null,
          company_name: detectedCompanyName,
          file_name: fileName,
          file_uri: fileUri,
          row_count: 0,
          total_amount: 0,
          status: 'failed',
          error: String(error.message || '').slice(0, 300),
          uploaded_by: user.email,
        }).catch(() => {});
      }
    }

    return Response.json({ inserted, skipped, files: files.length, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});