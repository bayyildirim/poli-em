import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Doğru çıkmış bir belgeden şirket/tür bazlı regex kalıpları öğrenir.
// Yapay zeka yalnızca BİR KEZ çağrılır; üretilen kalıplar PDF metnine karşı
// yerelde doğrulanır ve ExtractionPattern kayıtlarına yazılır. Sonraki belgeler
// yine kredisiz (regex) çıkarılır.

const MAX_TEXT_CHARS = 20000;
const MAX_PATTERN_LENGTH = 500;

const isPrivateIpv4 = (host) => {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a >= 224;
};

const assertPublicHttpsUrl = (raw) => {
  try {
    const u = new URL(String(raw || '').trim());
    const h = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.username || u.password || !h.includes('.') || h === 'localhost' || h.includes(':') || isPrivateIpv4(h)) return null;
    if (['.local', '.localhost', '.internal', '.intranet', '.corp', '.home.arpa'].some(s => h.endsWith(s))) return null;
    return u.href;
  } catch {
    return null;
  }
};

// extractPdfData ile aynı konum tabanlı PDF metin okuma
async function extractPdfText(fileUrl) {
  try {
    const safeUrl = assertPublicHttpsUrl(fileUrl);
    if (!safeUrl) return null;
    const res = await fetch(safeUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const buffer = new Uint8Array(await res.arrayBuffer());
    const { getDocumentProxy } = await import('npm:unpdf@0.12.1');
    const pdf = await getDocumentProxy(buffer);
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const rows = [];
      for (const item of content.items) {
        if (!item.str?.trim()) continue;
        const y = item.transform[5];
        let row = rows.find(r => Math.abs(r.y - y) < 2);
        if (!row) { row = { y, items: [] }; rows.push(row); }
        row.items.push({ x: item.transform[4], text: item.str });
      }
      pages.push(rows.sort((a, b) => b.y - a.y).map(r =>
        r.items.sort((a, b) => a.x - b.x).map(i => i.text).join(' ')
      ).join('\n'));
    }
    const clean = pages.join('\n\n').replace(/[ \t]+/g, ' ').trim();
    return clean || null;
  } catch (error) {
    console.log('PDF metin çıkarımı başarısız:', error?.message);
    return null;
  }
}

const isEmptyVal = (v) => v === undefined || v === null || String(v).trim() === '' || String(v).trim().toUpperCase() === 'NULL';

const foldCompare = (val) => String(val || '').trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

function parseAmountSmart(raw) {
  let s = String(raw ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  const neg = s.startsWith('-');
  s = s.replace(/^-/, '').replace(/[^0-9.,]/g, '');
  if (!s) return null;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');
  } else if (hasComma) {
    const tail = s.slice(s.lastIndexOf(',') + 1);
    s = tail.length === 2 ? s.replace(/,/g, '_').replace(/_(?=[^_]*$)/, '.').replace(/_/g, '') : s.replace(/,/g, '');
  } else if (hasDot) {
    const tail = s.slice(s.lastIndexOf('.') + 1);
    s = tail.length === 2 ? s.slice(0, s.lastIndexOf('.')).replace(/\./g, '') + '.' + tail : s.replace(/\./g, '');
  }
  const v = parseFloat(s);
  if (isNaN(v)) return null;
  return neg ? -v : v;
}

const toIsoDate = (raw) => {
  const m = String(raw || '').match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const iso = String(raw || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
};

// Öğrenilmeyecek alanlar: sistem tarafından hesaplanan veya belge etiketi olanlar
const SKIP_KEYS = new Set(['kur', 'para_birimi', 'document_type', 'zeyil_type', 'police_zeyil_adi']);

const KNOWN_TYPES = {
  police_no: 'text', dask_police_no: 'text', adi_soyadi: 'text', plaka: 'text',
  description: 'text', zeyil_konusu: 'text', zeyil_no: 'text',
  tanzim_tarihi: 'date', baslangic_tarihi: 'date', bitis_tarihi: 'date',
  'brüt_prim': 'currency', brut_prim: 'currency', prim: 'currency',
};

function guessType(key, value) {
  if (KNOWN_TYPES[key]) return KNOWN_TYPES[key];
  if (typeof value === 'number') return 'number';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return 'date';
  return 'text';
}

function sanitizeFlags(raw) {
  const cleaned = String(raw || '').split('').filter(c => 'ims'.includes(c)).join('');
  return cleaned || 'i';
}

function verifyCaptured(type, known, captured) {
  if (isEmptyVal(captured)) return false;
  if (type === 'currency' || type === 'number') {
    const a = parseAmountSmart(known);
    const b = parseAmountSmart(captured);
    return a != null && b != null && Math.abs(Math.abs(a) - Math.abs(b)) <= 0.005;
  }
  if (type === 'date') {
    const k = toIsoDate(known);
    return Boolean(k) && toIsoDate(captured) === k;
  }
  const k = foldCompare(known);
  const c = foldCompare(captured);
  if (!k || !c) return false;
  if (type === 'description') return k.length >= 6 && (c.includes(k) || k.includes(c));
  return c === k;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Yetkisiz' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Bu işlem için yetkiniz yok' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const { record_id, use_llm = true } = body || {};
    if (!record_id) return Response.json({ error: 'Kayıt kimliği gerekli' }, { status: 400 });

    const records = await base44.asServiceRole.entities.PolicyRecord.filter({ id: record_id }, null, 1);
    const record = records[0];
    if (!record) return Response.json({ error: 'Kayıt bulunamadı' }, { status: 404 });

    const fileUrl = record.file_url || record.template_file_url;
    if (!fileUrl) return Response.json({ error: 'Belge dosyası bulunamadı' }, { status: 400 });

    const extracted = record.extracted_data || {};
    const pdfText = await extractPdfText(fileUrl);
    if (body?.preview_text === true) {
      const start = Number(body?.offset) || 0;
      return Response.json({ success: Boolean(pdfText), text_length: pdfText?.length || 0, text: pdfText ? pdfText.slice(start, start + MAX_TEXT_CHARS) : null });
    }
    if (!record.company_id) return Response.json({ error: 'Şirket tanımlı olmadan kalıp öğrenilemez' }, { status: 400 });
    if (!pdfText) return Response.json({ error: 'PDF metni okunamadı (taranmış belge olabilir)' }, { status: 400 });

    const candidates = Object.keys(extracted)
      .filter(k => !k.startsWith('_') && !SKIP_KEYS.has(k) && !isEmptyVal(extracted[k]))
      .map(k => ({ key: k, value: extracted[k], type: guessType(k, extracted[k]) }));

    if (candidates.length === 0) {
      return Response.json({ success: false, message: 'Öğrenilecek dolu alan yok', learned: [], skipped: [] });
    }

    // Daha önce öğrenilmiş/kayıtlı kalıpları atla
    const existing = await base44.asServiceRole.entities.ExtractionPattern
      .filter({ company_id: record.company_id }, null, 200).catch(() => []);
    const existingByField = new Map();
    for (const p of existing) {
      if (!existingByField.has(p.field_key)) existingByField.set(p.field_key, []);
      existingByField.get(p.field_key).push(p.pattern);
    }

    const skipped = [];
    const toLearn = candidates.filter(c => {
      if (existingByField.has(c.key) && existingByField.get(c.key).length > 0) {
        skipped.push({ field_key: c.key, reason: 'Bu alan için kalıp zaten tanımlı' });
        return false;
      }
      return true;
    });

    if (toLearn.length === 0) {
      return Response.json({ success: true, learned: [], skipped, message: 'Tüm alanlar için kalıp mevcut' });
    }

    if (use_llm !== true) {
      return Response.json({ success: false, message: 'Kalıp üretimi için yapay zeka çağrısı gerekli', skipped });
    }

    const fieldList = toLearn.map(c => `- ${c.key} (${c.type}): "${String(c.value)}"`).join('\n');

    const prompt = `Aşağıda bir Türkçe sigorta poliçesi PDF'sinden konum tabanlı okunmuş metin ve bu belge için DOĞRU olduğu bilinen alan değerleri var.
Görev: her alan için, bu METİN üzerinde çalışan ve değeri 1. yakalama grubunda döndüren bir JS regex kalıbı yaz.

BİLİNEN DOĞRU DEĞERLER:
${fieldList}

KURALLAR:
- "pattern" alanına SADECE regex gövdesini yaz: eğik çizgi (/) veya bayrak EKLEME. JS RegExp olarak derlenecek.
- Değeri yakalayan grup 1. grup olmalı; "group" alanına grup numarasını yaz.
- "flags" yalnızca "i", "m", "s" harflerinden oluşabilir (g YASAK).
- Kalıp, verilen METİNDE tam olarak bu değeri yakalamalı. Metinde olmayan biçimleri varsayma.
- Türkçe karakterleri (İ, Ş, Ğ, Ü, Ö, Ç) olduğu gibi kullan; büyük/küçük farkı için "i" bayrağı yeterlidir.
- Etiket ile değer arasında boşluk/satır geçişi olabilir: \\s* ve [^\\n]{0,40} gibi esnek aralıklar kullan.
- Değerin KENDİ içindeki boşlukları mutlaka yakala: "17 HU 422" için (\\d{2}\\s[A-Z]{1,3}\\s?\\d{2,4}) gibi. Yakalanan metin değerle birebir aynı olmalı.
- Belgeye özel sabit değerleri (isim, plaka, numara) kalıbın içine gömme; yalnızca "description" alanında belgenin başlığı birebir kullanılabilir.
- Değer etiketten ÖNCE geliyorsa bunu da hesaba kat.
- Greedy ve tehlikeli yapılardan kaçın (.* yerine [^\\n]* tercih et). Kalıbı kısa tut (max 300 karakter).
- Emin olmadığın alanı listeye hiç ekleme.

Aşağıdaki METİN üzerinde her kalıbı zihninde test et; yalnızca gerçekten eşleşenleri döndür.

DÖNDÜR: JSON

--- METİN ---
${pdfText.slice(0, MAX_TEXT_CHARS)}
--- SON ---`;

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      model: 'gemini_3_flash',
      response_json_schema: {
        type: 'object',
        properties: {
          patterns: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field_key: { type: 'string' },
                pattern: { type: 'string' },
                flags: { type: 'string' },
                group: { type: 'number' }
              },
              required: ['field_key', 'pattern']
            }
          }
        },
        required: ['patterns']
      }
    });

    const proposed = Array.isArray(result?.patterns) ? result.patterns : [];
    const learned = [];

    for (const p of proposed) {
      const candidate = toLearn.find(c => c.key === p.field_key);
      if (!candidate) { skipped.push({ field_key: p.field_key, reason: 'Alan listede yok' }); continue; }
      const patternStr = String(p.pattern || '').trim();
      if (!patternStr || patternStr.length > MAX_PATTERN_LENGTH) {
        skipped.push({ field_key: candidate.key, reason: 'Kalıp boş veya çok uzun' });
        continue;
      }
      const flags = sanitizeFlags(p.flags);
      const group = Number.isInteger(p.group) && p.group > 0 ? p.group : 1;

      let captured = null;
      try {
        const m = pdfText.match(new RegExp(patternStr, flags));
        captured = m?.[group];
      } catch (e) {
        skipped.push({ field_key: candidate.key, reason: 'Kalıp derlenemedi' });
        continue;
      }

      if (!verifyCaptured(candidate.type, candidate.value, captured)) {
        skipped.push({ field_key: candidate.key, reason: 'Doğrulama başarısız (beklenen değeri yakalamadı)' });
        continue;
      }

      await base44.asServiceRole.entities.ExtractionPattern.create({
        company_id: record.company_id,
        company_name: record.company_name || null,
        policy_type_name: record.policy_type_name || null,
        field_key: candidate.key,
        pattern: patternStr,
        flags,
        group,
        value_type: candidate.type === 'currency' ? 'currency' : (candidate.type === 'date' || candidate.type === 'number' ? candidate.type : 'text'),
        priority: 5,
        is_active: true,
        notes: `YZ ile öğrenildi (örnek: ${record.file_name || record.id})`
      });
      learned.push({ field_key: candidate.key, pattern: patternStr, flags, group, value_type: candidate.type });
    }

    console.log(`[LEARN] ${record.file_name} → öğrenilen: ${learned.length}, atlanan: ${skipped.length}`);
    return Response.json({ success: true, learned, skipped, text_length: pdfText.length });
  } catch (error) {
    console.error('Kalıp öğrenme hatası:', error?.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});