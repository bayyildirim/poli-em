// GEÇİCİ: Eksi prime çevrilmiş kayıtların PDF metnini kontrol eder. LLM çağırmaz.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const fold = (s) => String(s || '').toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C').replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U');

async function pdfText(url) {
  const res = await fetch(url);
  const buffer = new Uint8Array(await res.arrayBuffer());
  const { extractText, getDocumentProxy } = await import('npm:unpdf@0.12.1');
  const pdf = await getDocumentProxy(buffer);
  const { text } = await extractText(pdf, { mergePages: true });
  return String(text || '').replace(/[ \t]+/g, ' ').trim();
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const { ids = [] } = await req.json();
  const out = [];
  for (const id of ids) {
    const [r] = await base44.asServiceRole.entities.PolicyRecord.filter({ id }, null, 1);
    if (!r?.file_url) { out.push({ id, error: 'no file' }); continue; }
    try {
      const t = await pdfText(r.file_url);
      const up = fold(t);
      const head = up.slice(0, 2500);
      const cancelHead = (head.match(/\b(IPTAL|IADE|FESIH|TENZIL|PIRIMSIZ|PRIMSIZ)\b/g) || []);
      const primM = up.match(/(?:TOPLAM\s*)?BRUT\s*PRIM[^0-9\-]{0,20}(-?[\d.,]+)/);
      const negPrim = /-\s*\d/.test(up.match(/BRUT\s*PRIM[^0-9\-]{0,20}(-?\s*[\d.,]+)/)?.[1] || '') || /\(\s*[\d.,]+\s*\)\s*(TL|TRY)/.test(up.slice(0, 4000));
      const zeyilNo = up.match(/(?:ZEYIL|EK\s*BELGE)\s*NO[^0-9]{0,15}(\d{1,3})/)?.[1] ?? null;
      const zeyilKonu = t.match(/(?:Zeyil|Ek\s*Belge)\s*(?:Konusu|Nedeni|Türü|Tipi|Açıklaması)[^\n:]{0,20}:?\s*([^\n]{3,60})/i)?.[1]?.trim() ?? null;
      out.push({ id, file: r.file_name, chars: t.length, cancelHead: [...new Set(cancelHead)], textPrim: primM?.[1] ?? null, negPrim, zeyilNo, zeyilKonu, dbPrim: r.extracted_data?.brüt_prim });
    } catch (e) {
      out.push({ id, file: r.file_name, error: e?.message });
    }
  }
  return Response.json({ results: out });
});