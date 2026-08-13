// GEÇİCİ: PDF metninde belirli anahtar kelimelerin çevresini gösterir. LLM çağırmaz.
Deno.serve(async (req) => {
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const url = String(body.url || '');
  const keys = body.keys || ['ADI', 'SIGORTALI', 'SİGORTALI', 'N*****R'];
  const span = Number(body.span || 300);

  const res = await fetch(url);
  const buffer = new Uint8Array(await res.arrayBuffer());
  const { extractText, getDocumentProxy } = await import('npm:unpdf@0.12.1');
  const pdf = await getDocumentProxy(buffer);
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