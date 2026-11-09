import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Eski çıkarım kodunda para birimi, belgedeki ilk "EUR/USD/GBP" ifadesinden
// (ör. "Sigorta Konusu / Bedel ( EUR )" başlığı) alınabiliyordu; tutarlar ise TL
// olabiliyordu. Bu fonksiyon kayıtları PDF metninden yeniden kontrol eder ve
// para birimini tutarların kendi birimine göre düzeltir.

const QUEUE_KEY = 'fix_policy_currency_queue';
const FOREIGN = ['EUR', 'USD', 'GBP'];
const CONCURRENCY = 5;

const foldTr = (s) => String(s || '').toLocaleUpperCase('tr-TR')
  .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C')
  .replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U');

function detectPremiumCurrency(text) {
  const up = foldTr(text);
  const normalize = raw => ({ TL: 'TRY', '₺': 'TRY', '€': 'EUR', '$': 'USD' }[raw] || raw);
  const amountCurrency = up.match(/(?:BRUT\s*PRIM|GROSS\s*PREMIUM|NET\s*PRIM|NET\s*PREMIUM|POLICE\s*PRIMI|ODENECEK\s*(?:PRIM|TUTAR)|TOPLAM\s*PRIM)[ \t]*(?:\/[ \t]*[A-Z ]+)?[ \t:]*-?\d[\d., \t]*[ \t]*(TRY|TL|USD|EUR|GBP|₺|€|\$)(?![A-Z])/);
  if (amountCurrency) return normalize(amountCurrency[1]);
  const premiumHeader = up.match(/(?:PRIM\s*BILGILERI|PREMIUM\s*(?:DETAILS|INFORMATION)|BRUT\s*PRIM|GROSS\s*PREMIUM)[^\n]{0,80}?\b(TRY|TL|USD|EUR|GBP)\b/);
  if (premiumHeader) return normalize(premiumHeader[1]);
  const labeled = up.match(/(?:PARA\s*BIRIMI|DOVIZ\s*CINSI|CURRENCY)[ \t:]*\b(TRY|TL|USD|EUR|GBP)\b/);
  if (labeled) return normalize(labeled[1]);
  const payment = up.match(/\bTARIHINDE[ \t]+-?\d[\d., \t]*[ \t]*(TRY|TL|USD|EUR|GBP)\b/);
  return payment ? normalize(payment[1]) : null;
}

const toIsoDate = (raw) => {
  const m = String(raw || '').match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const iso = String(raw || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
};

async function fetchPolicyDateRate(currency, rawDate) {
  const cur = String(currency || '').toUpperCase();
  const date = toIsoDate(rawDate);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  if (!FOREIGN.includes(cur)) return null;
  // İleri tarihli/geçersiz düzenleme tarihinde en son yayımlanan kura düşülür (prim 0 kalmasın).
  const pastDate = date && date <= today ? date : null;
  const res = await fetch(pastDate
    ? `https://api.frankfurter.dev/v1/${pastDate}?base=${cur}&symbols=TRY`
    : `https://api.frankfurter.dev/v1/latest?base=${cur}&symbols=TRY`);
  if (!res.ok) return null;
  const json = await res.json();
  if (!(json.rates?.TRY > 0) || !json.date || (pastDate && json.date > pastDate)) return null;
  return { rate: json.rates.TRY, date: json.date, requested_date: pastDate || date || today, source: pastDate ? 'historical' : 'latest' };
}

const BLOCKED_HOST_SUFFIXES = ['.local', '.localhost', '.internal', '.intranet', '.corp', '.home.arpa'];

const isPrivateIpv4 = (host) => {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return a >= 224;
};

// Kayıttaki dosya adresi kullanıcı kontrolünde olabilir; iç ağ adreslerine istek atılmaz (SSRF).
const assertPublicFileUrl = (raw) => {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return null;
  if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some(s => host.endsWith(s))) return null;
  if (host.includes(':')) return null;
  if (isPrivateIpv4(host)) return null;
  return url.href;
};

async function extractTextFromUrl(url) {
  const safeUrl = assertPublicFileUrl(url);
  if (!safeUrl) return null;
  const res = await fetch(safeUrl);
  if (!res.ok) return null;
  const buffer = new Uint8Array(await res.arrayBuffer());
  const { extractText } = await import('npm:unpdf@0.12.1');
  const { text } = await extractText(buffer, { mergePages: true });
  const clean = String(text || '').replace(/[ \t]+/g, ' ').trim();
  return clean || null;
}

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Yetkisiz erişim' }, { status: 403 });
    }

    let body = {};
    try { body = await req.json(); } catch (_) {}
    const limit = Math.min(Math.max(parseInt(body.limit, 10) || 40, 1), 120);
    const dryRun = body.dry_run === true;
    const reset = body.reset === true;

    const sr = base44.asServiceRole.entities;

    // Kuyruk: döviz olarak işaretlenmiş kayıt kimlikleri (tek seferlik kurulur)
    const settingsList = await sr.AppSettings.filter({ key: QUEUE_KEY }, null, 1).catch(() => []);
    let queue = [];
    if (!reset && settingsList[0]?.value) {
      try { queue = JSON.parse(settingsList[0].value)?.ids || []; } catch { queue = []; }
    }
    if (queue.length === 0 || reset) {
      queue = [];
      for (const cur of FOREIGN) {
        const rows = await sr.PolicyRecord.filter({ 'extracted_data.para_birimi': cur }, null, 500);
        rows.forEach(r => queue.push(r.id));
      }
      console.log(`Kuyruk kuruldu: ${queue.length} kayıt`);
      if (!dryRun) {
        if (settingsList[0]?.id) await sr.AppSettings.update(settingsList[0].id, { value: JSON.stringify({ ids: queue }) });
        else await sr.AppSettings.create({ key: QUEUE_KEY, value: JSON.stringify({ ids: queue }) });
      }
      if (dryRun) return Response.json({ queue_size: queue.length });
    }

    const batch = queue.slice(0, limit);
    const examples = [];
    let processed = 0;
    let fixed = 0;

    for (const group of chunk(batch, CONCURRENCY)) {
      await Promise.all(group.map(async (id) => {
        const record = await sr.PolicyRecord.get(id).catch(() => null);
        if (!record) return;
        const data = record.extracted_data || {};
        if ((data._manual_fields || []).includes('para_birimi')) return;

        let pdfText = null;
        const url = record.file_url || record.template_file_url;
        if (url) pdfText = await extractTextFromUrl(url).catch(() => null);
        if (!pdfText) {
          const preOcr = data._ocr_text;
          if (typeof preOcr === 'string' && preOcr.trim()) pdfText = preOcr;
        }
        if (!pdfText) return;

        const current = String(data.para_birimi || '').toUpperCase();
        const detected = detectPremiumCurrency(pdfText);
        if (!detected || detected === current) return;

        const newData = { ...data, para_birimi: detected };
        if (detected === 'TRY') {
          newData.kur = 1;
          delete newData.kur_source;
          delete newData.kur_date;
          delete newData.kur_requested_date;
          newData._auto_filled = (Array.isArray(newData._auto_filled) ? newData._auto_filled : []).filter(k => k !== 'kur');
        } else if (!(data._manual_fields || []).includes('kur')) {
          const rate = await fetchPolicyDateRate(detected, data.tanzim_tarihi);
          newData.kur = rate?.rate ?? null;
          newData.kur_source = rate?.source || 'historical';
          newData.kur_date = rate?.date ?? null;
          newData.kur_requested_date = toIsoDate(data.tanzim_tarihi);
        }
        delete newData._ocr_text;

        await sr.PolicyRecord.update(id, { extracted_data: newData });
        fixed++;
        if (examples.length < 15) examples.push({ file: record.file_name, from: current, to: detected });
      }));
      processed += group.length;
    }

    if (!dryRun) {
      const remainder = queue.slice(batch.length);
      if (settingsList[0]?.id) await sr.AppSettings.update(settingsList[0].id, { value: JSON.stringify({ ids: remainder }) });
      else await sr.AppSettings.create({ key: QUEUE_KEY, value: JSON.stringify({ ids: remainder }) });
    }

    return Response.json({
      processed,
      fixed,
      remaining: queue.length - batch.length,
      examples
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});