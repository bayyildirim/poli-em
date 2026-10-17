import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const COMMISSION_SCHEMA = {
  type: 'object',
  properties: {
    company_name: { type: 'string', description: 'Belgeyi düzenleyen SİGORTA ŞİRKETİNİN adı (örn: Aksigorta, Anadolu Sigorta, Allianz). DİKKAT: "TSY SİGORTA" acentenin kendi adıdır, sigorta şirketi olarak kesinlikle TSY SİGORTA yazma; belgede sigorta şirketi adı yoksa boş bırak.' },
    commission_amount: { type: 'string', description: 'Belgede net komisyon toplamı ayrıca yazıyorsa o tutar (TL). Belgede sadece İstihsal ve İptal sütunları varsa burayı BOŞ bırak (İstihsal tutarını buraya yazma).' },
    istihsal: { type: 'string', description: 'Toplam İstihsal/üretim tutarı (TL). Sütun başlığı "İstihsal", "Üretim" veya "Prim" olabilir. Belgedeki yazımıyla, örn: 64,656.47. Yoksa boş bırak' },
    iptal: { type: 'string', description: 'Toplam İptal tutarı (TL). Sütun başlığı "İptal" olabilir. Belgedeki yazımıyla, örn: 8,248.71. Yoksa boş bırak' },
    period: { type: 'string', description: 'Belgenin dönemi (YYYY-MM)' },
    note: { type: 'string', description: 'Belgedeki açıklama' },
  },
};

const BANK_SCHEMA = {
  type: 'object',
  properties: {
    date: { type: 'string', description: 'Hareket tarihi (GG.AA.YYYY)' },
    description: { type: 'string', description: 'Hareket açıklaması' },
    amount: { type: 'string', description: 'Tutar; hesaba giren pozitif, hesaptan çıkan negatif, örn: -1.250,50' },
  },
};

const foldTr = (value) => String(value || '').toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U');

function toAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let text = String(value ?? '').replace(/\s/g, '').replace(/[^\d.,-]/g, '');
  if (!text) return 0;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    text = lastComma > lastDot
      ? text.replace(/\./g, '').replace(',', '.')
      : text.replace(/,/g, '');
  } else if (lastComma > -1) {
    text = text.replace(',', '.');
  } else if (lastDot > -1 && text.length - lastDot - 1 === 3 && text.length > 4) {
    text = text.replace(/\./g, '');
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toPeriod(raw) {
  const text = String(raw || '').trim();
  const iso = text.match(/(\d{4})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${String(iso[2]).padStart(2, '0')}`;
  const full = text.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (full) return `${full[3]}-${String(full[2]).padStart(2, '0')}`;
  const monthYear = text.match(/(\d{1,2})[./-](\d{4})/);
  if (monthYear) return `${monthYear[2]}-${String(monthYear[1]).padStart(2, '0')}`;
  return null;
}

function toIsoDate(raw) {
  const text = String(raw || '');
  const tr = text.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (tr) return `${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}`;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
}

function matchCompanyByName(text, companies) {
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

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const source = ['belge', 'program', 'banka'].includes(body.source) ? body.source : 'belge';
    const period = String(body.period || '');
    const files = (Array.isArray(body.files) ? body.files : []).slice(0, 10);
    if (!period || files.length === 0) return Response.json({ error: 'Eksik parametre' }, { status: 400 });

    const companies = await base44.entities.Company.list();
    const jsonSchema = source === 'banka' ? BANK_SCHEMA : COMMISSION_SCHEMA;
    const errors = [];
    let inserted = 0;

    for (const file of files) {
      const fileUri = String(file?.file_uri || '');
      if (!fileUri) continue;
      const fileName = String(file?.file_name || '');

      try {
        const signed = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri, expires_in: 900 });
        const extracted = await base44.integrations.Core.ExtractDataFromUploadedFile({
          file_url: signed.signed_url,
          json_schema: jsonSchema,
        });
        if (extracted?.status !== 'success') throw new Error(extracted?.details || 'Dosya okunamadı');
        const output = extracted.output;
        const rows = Array.isArray(output) ? output : (output && typeof output === 'object' ? [output] : []);

        let fileRows = 0;
        let fileTotal = 0;

        if (source === 'banka') {
          const payload = rows.map(row => {
            const isoDate = toIsoDate(row.date);
            const company = matchCompanyByName(row.description, companies);
            return {
              period: isoDate ? isoDate.slice(0, 7) : period,
              transaction_date: isoDate,
              description: String(row.description || '').trim() || null,
              amount: toAmount(row.amount),
              company_id: company?.id || null,
              company_name: company?.name || null,
              matched: Boolean(company),
              file_name: fileName,
            };
          }).filter(row => row.amount !== 0);
          for (let i = 0; i < payload.length; i += 500) {
            const created = await base44.entities.BankTransaction.bulkCreate(payload.slice(i, i + 500));
            inserted += created.length;
            fileRows += created.length;
          }
          fileTotal = payload.reduce((sum, row) => sum + row.amount, 0);
        } else {
          const payload = rows.map(row => {
            const rawCompanyName = String(row.company_name || '').trim();
            const isOwnAgency = foldTr(rawCompanyName).includes('TSY SIGORTA');
            const cleanCompanyName = isOwnAgency ? '' : rawCompanyName;
            const company = matchCompanyByName(cleanCompanyName, companies) || matchCompanyByName(fileName, companies);
            // Belgede toplam komisyon verilmiyorsa (veya komisyon alanına yanlışlıkla istihsal yazılmışsa) istihsalden iptaller düşülür
            const commission = toAmount(row.commission_amount ?? row.amount);
            const istihsal = toAmount(row.istihsal ?? row.production);
            const iptal = toAmount(row.iptal ?? row.cancellation);
            const netProduction = Math.round((istihsal - iptal) * 100) / 100;
            const useNetFromIstihsal = istihsal > 0 && (commission === 0 || (iptal > 0 && Math.abs(commission - istihsal) < 0.01));
            const finalAmount = useNetFromIstihsal ? netProduction : (commission !== 0 ? commission : netProduction);
            return {
              period: toPeriod(row.period) || period,
              source,
              company_id: company?.id || null,
              company_name: company?.name || cleanCompanyName || 'Tanımsız',
              amount: finalAmount,
              note: row.note || null,
              file_name: fileName,
            };
          }).filter(row => row.amount !== 0);
          for (let i = 0; i < payload.length; i += 500) {
            const created = await base44.entities.CommissionRecord.bulkCreate(payload.slice(i, i + 500));
            inserted += created.length;
            fileRows += created.length;
          }
          fileTotal = payload.reduce((sum, row) => sum + row.amount, 0);
        }

        await base44.entities.ReconciliationFile.create({
          period,
          source,
          file_name: fileName,
          file_uri: fileUri,
          row_count: fileRows,
          total_amount: fileTotal,
          status: 'ok',
          uploaded_by: user.email,
        });
      } catch (error) {
        errors.push(`${fileName}: ${error.message}`);
        await base44.entities.ReconciliationFile.create({
          period,
          source,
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

    return Response.json({ inserted, files: files.length, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});