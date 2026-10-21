import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Şirketin web sitesi adresinden gerçek logo görselini bulur.
// Site adresi doğrudan görsel olarak gösterilemediği için <img> etiketi kırılıyordu.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const IMG_RE = /\.(png|jpe?g|svg|webp|gif|ico)(\?.*)?$/i;

const absolute = (href, base) => {
  try { return new URL(href, base).href; } catch { return null; }
};

async function isImage(url) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA } });
    if (!res.ok) return false;
    return String(res.headers.get('content-type') || '').toLowerCase().startsWith('image/');
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    await base44.auth.me();
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  let body = {};
  try { body = await req.json(); } catch (_) {}
  const raw = String(body.url || '').trim();
  if (!raw) return Response.json({ logo_url: null });

  if (IMG_RE.test(raw)) return Response.json({ logo_url: raw });

  let pageUrl;
  try {
    pageUrl = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).href;
  } catch {
    return Response.json({ logo_url: null });
  }

  let html = '';
  try {
    const res = await fetch(pageUrl, { headers: { 'user-agent': UA } });
    if (!res.ok) return Response.json({ logo_url: null });
    html = await res.text();
  } catch {
    return Response.json({ logo_url: null });
  }

  const found = [];
  const push = (href) => {
    const abs = href ? absolute(href, pageUrl) : null;
    if (abs && !found.includes(abs)) found.push(abs);
  };

  for (const m of html.matchAll(/<img[^>]+src=["']([^"']*)logo[^"']*["']/gi)) push(m[1]);
  for (const m of html.matchAll(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*href=["']([^"']+)["']/gi)) push(m[1]);
  for (const m of html.matchAll(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/gi)) push(m[1]);
  for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/gi)) push(m[1]);
  for (const m of html.matchAll(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["']/gi)) push(m[1]);

  for (const candidate of found.slice(0, 6)) {
    if (await isImage(candidate)) return Response.json({ logo_url: candidate });
  }
  return Response.json({ logo_url: null });
});