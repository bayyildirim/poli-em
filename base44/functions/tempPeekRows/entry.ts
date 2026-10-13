import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
// Yöneticiye özel: PDF'i satır satır (koordinat bazlı) okuyup anahtar kelimeyi
// içeren satırların çevresini döner. LLM çağırmaz, yalnızca teşhis amaçlıdır.
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const url = String(body.url || '');
  const keys = (body.keys || []).map(k => String(k).toLocaleUpperCase('tr-TR').replace(/İ/g, 'I'));
  const before = Number(body.before ?? 2);
  const after = Number(body.after ?? 4);
  const maxHits = Number(body.max_hits ?? 6);
  const maxPages = Number(body.max_pages ?? 10);

  const res = await fetch(url);
  const buffer = new Uint8Array(await res.arrayBuffer());
  const { getDocumentProxy } = await import('npm:unpdf@0.12.1');
  const pdf = await getDocumentProxy(buffer);
  const pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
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

  const out = [];
  if (body.head_rows) {
    const pIdx = Number(body.page ?? 1) - 1;
    const lines = (pages[pIdx] || '').split('\n');
    const offset = Number(body.offset ?? 0);
    return Response.json({ pages: pages.length, head_rows: lines.slice(offset, offset + Number(body.head_rows)) });
  }
  pages.forEach((pageText, pi) => {
    const lines = pageText.split('\n');
    lines.forEach((line, li) => {
      // Font kaynaklı harf ayrılmalarını tolere et: "Poli ç e No" → "POLICENO"
      const folded = line.toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/[ \t]+/g, '');
      if (!keys.some(k => folded.includes(k.replace(/[ \t]+/g, '')))) return;
      if (out.length >= maxHits) return;
      out.push({
        page: pi + 1,
        line: li,
        context: lines.slice(Math.max(0, li - before), li + after + 1).join(' | '),
      });
    });
  });
  return Response.json({ pages: pages.length, hits: out });
});