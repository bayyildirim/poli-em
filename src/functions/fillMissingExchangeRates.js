import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const TCMB_BASE_URL = 'https://www.tcmb.gov.tr/kurlar';

function parseDateParts(value) {
  if (!value) return null;
  const str = String(value).trim();

  const isoDate = new Date(str);
  if (!Number.isNaN(isoDate.getTime())) {
    return {
      day: String(isoDate.getDate()).padStart(2, '0'),
      month: String(isoDate.getMonth() + 1).padStart(2, '0'),
      year: String(isoDate.getFullYear()),
    };
  }

  const parts = str.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
  if (parts) {
    return {
      day: parts[1],
      month: parts[2],
      year: parts[3],
    };
  }

  return null;
}

function getCurrencyCode(record) {
  const currency = String(record?.extracted_data?.para_birimi || '').trim().toUpperCase();
  if (!currency || currency === 'TRY' || currency === 'TL') return null;
  return currency;
}

function shouldFillRate(record) {
  const existingRate = record?.extracted_data?.kur;
  const currencyCode = getCurrencyCode(record);
  return currencyCode && !(typeof existingRate === 'number' && existingRate > 0);
}

async function fetchTcmbRate({ day, month, year, currencyCode }) {
  const fileName = `${month}${year}.xml`;
  const url = `${TCMB_BASE_URL}/${year}${month}/${fileName}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`TCMB verisi alınamadı (${response.status})`);
  }

  const xml = await response.text();
  const dateNeedle = `Tarih=\"${day}.${month}.${year}\"`;
  if (!xml.includes(dateNeedle)) {
    throw new Error('TCMB tarihinde kur bulunamadı');
  }

  const currencyRegex = new RegExp(`<Currency[^>]*CurrencyCode=\"${currencyCode}\"[\\s\\S]*?<ForexSelling>(.*?)<\\/ForexSelling>`, 'i');
  const match = xml.match(currencyRegex);

  if (!match?.[1]) {
    throw new Error(`${currencyCode} için satış kuru bulunamadı`);
  }

  const rate = parseFloat(match[1].replace(',', '.'));
  if (!rate || Number.isNaN(rate)) {
    throw new Error(`${currencyCode} kuru okunamadı`);
  }

  return rate;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const records = await base44.entities.PolicyRecord.list('-created_date', 1000);
    const candidates = records.filter((record) => shouldFillRate(record));

    let updated = 0;
    let skipped = 0;
    const errors = [];

    for (const record of candidates) {
      const currencyCode = getCurrencyCode(record);
      const dateParts = parseDateParts(
        record?.extracted_data?.baslangic_tarihi || record?.extracted_data?.başlangıç_tarihi
      );

      if (!currencyCode || !dateParts) {
        skipped += 1;
        continue;
      }

      try {
        const rate = await fetchTcmbRate({ ...dateParts, currencyCode });
        await base44.entities.PolicyRecord.update(record.id, {
          extracted_data: {
            ...(record.extracted_data || {}),
            kur: rate,
          },
        });
        updated += 1;
      } catch (error) {
        errors.push({
          record_id: record.id,
          file_name: record.file_name,
          message: error.message,
        });
      }
    }

    return Response.json({
      success: true,
      scanned: records.length,
      candidates: candidates.length,
      updated,
      skipped,
      errors,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});