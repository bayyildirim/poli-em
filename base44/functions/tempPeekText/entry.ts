import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
// Yöneticiye özel PDF metin incelemesi; LLM çağırmaz.
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const url = String(body.url || '');
  const keys = body.keys || ['ADI', 'SIGORTALI', 'SİGORTALI', 'N*****R'];
  const span = Number(body.span || 300);

  const res = await fetch(url);
  const buffer = new Uint8Array(await res.arrayBuffer());
  const { extractText, getDocumentProxy } = await import('npm:unpdf@0.12.1');
  const pdf = await getDocumentProxy(buffer);
  if (body.layout) {
    const pages = [];
    for (let n = 1; n <= Math.min(pdf.numPages, 2); n++) {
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
      pages.push(rows.sort((a,b) => b.y-a.y).map(r => r.items.sort((a,b) => a.x-b.x).map(i => i.text).join(' ')).join('\n'));
    }
    return Response.json({ layout: pages.join('\n\n') });
  }
  const { text } = await extractText(pdf, { mergePages: true });
  const clean = String(text || '').replace(/[ \t]+/g, ' ').trim();

  const hits = [];
  for (const k of keys) {
    let idx = -1;
    let count = 0;
    while ((idx = clean.indexOf(k, idx + 1)) !== -1 && count < 3) {
      hits.push({ key: k, at: idx, context: clean.slice(Math.max(0, idx - 80), idx + span) });
      count++;
    }
  }
  return Response.json({ total_chars: clean.length, head: clean.slice(0, 600), hits });
});