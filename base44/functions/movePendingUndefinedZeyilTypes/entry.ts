import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function retry(fn, maxRetries = 6, initialDelay = 1000) {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      return await fn();
    } catch (e) {
      if (e?.response?.status === 429 || e?.status === 429) {
        attempt++;
        await wait(initialDelay * Math.pow(2, attempt) + Math.random() * 1000);
      } else {
        throw e;
      }
    }
  }
  throw new Error('Rate limit exceeded after retries');
}

// PolicyDetailModal'daki normalizeText ile birebir aynı
const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const getDocType = (r) => {
  const raw = String(r?.document_type || r?.extracted_data?.police_zeyil_adi || '').trim();
  const n = normalizeText(raw);
  if (!n) return null;
  // "police" => Poliçe (normalize sonrası "police"), aksi halde Zeyil
  if (n === 'police' || n === 'policebelgesi') return 'Poliçe';
  return 'Zeyil';
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const dryRun = Boolean(body.dry_run);
    const maxUpdates = body.max_updates || 100;

    // Tanımlı zeyil türlerini UserSettings'ten oku (admin kullanıcının ayarları)
    const settings = await retry(() => base44.asServiceRole.entities.UserSettings.filter({ user_email: user.email }));
    let definedTypes = [];
    for (const s of settings) {
      if (s.zeyil_type_groups) {
        try { definedTypes = Object.keys(JSON.parse(s.zeyil_type_groups) || {}); break; } catch {}
      }
      if (s.zeyil_types) {
        try {
          const parsed = JSON.parse(s.zeyil_types);
          definedTypes = Array.isArray(parsed) ? parsed : Object.keys(parsed || {});
          break;
        } catch {}
      }
    }

    if (definedTypes.length === 0) {
      return Response.json({ error: 'Tanımlı zeyil türü bulunamadı. Önce Zeyil Tanımları sayfasından tür ekleyin.' }, { status: 400 });
    }

    const definedSet = new Set(definedTypes.map(normalizeText));

    let scanned = 0;
    let moved = 0;
    const samples = [];
    let skip = 0;
    const limit = 200;

    while (true) {
      const batch = await retry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip));
      if (batch.length === 0) break;
      scanned += batch.length;

      for (const r of batch) {
        if (r.extraction_status === 'pending_template') continue;
        const docType = getDocType(r);
        if (docType !== 'Zeyil') continue;
        const currentZt = r.zeyil_type || (docType === 'Zeyil' ? r.extracted_data?.police_zeyil_adi : null);
        if (!currentZt) continue;
        if (definedSet.has(normalizeText(currentZt))) continue;

        if (samples.length < 20) {
          samples.push({ file_name: r.file_name, company_name: r.company_name, zeyil_type: currentZt });
        }
        if (!dryRun) {
          await retry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, { extraction_status: 'pending_template' }));
          await wait(120);
        }
        moved++;
        if (!dryRun && moved >= maxUpdates) {
          return Response.json({ success: true, done: false, has_more: true, dry_run: dryRun, scanned, moved, samples });
        }
      }
      skip += limit;
    }

    return Response.json({ success: true, done: true, has_more: false, dry_run: dryRun, scanned, moved, samples });
  } catch (error) {
    console.error('[movePendingUndefinedZeyilTypes]', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});