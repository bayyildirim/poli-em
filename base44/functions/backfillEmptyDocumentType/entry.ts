import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(r => setTimeout(r, ms));
const withRetry = async (op, max = 4) => {
  let last;
  for (let i = 0; i < max; i++) {
    try { return await op(); } catch (e) {
      last = e;
      const s = e?.status || e?.response?.status;
      if (![429, 500, 502, 503].includes(s) || i === max - 1) throw e;
      await wait(1500 * (i + 1));
    }
  }
  throw last;
};

const norm = (s) => String(s || '').toLocaleLowerCase('tr-TR')
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const POLICE_VARIANTS = new Set(['police', 'policee', 'policepolice', 'policepoliçe', 'poliçe', 'policebelgesi']);

const resolveMappedZeyilType = (rawValue, zeyilTypeGroups = {}) => {
  const n = norm(rawValue);
  if (!n) return null;
  if (POLICE_VARIANTS.has(n)) return 'Poliçe';
  // Birebir
  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    if (norm(mainType) === n) return mainType;
    if ((aliases || []).some(a => norm(a) === n)) return mainType;
  }
  // Substring (en uzun)
  let best = null, bestLen = 0;
  for (const [mainType, aliases] of Object.entries(zeyilTypeGroups || {})) {
    const mn = norm(mainType);
    if (mn && mn !== 'police' && n.includes(mn) && mn.length > bestLen) { best = mainType; bestLen = mn.length; }
    for (const a of (aliases || [])) {
      const an = norm(a);
      if (an && n.includes(an) && an.length > bestLen) { best = mainType; bestLen = an.length; }
    }
  }
  return best;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    let body = {};
    try { body = await req.json(); } catch (_) {}
    const dryRun = body.dry_run === true;
    const maxToProcess = body.max_to_process || 300;

    // zeyilTypeGroups'ı UserSettings'ten topla
    const userSettings = await withRetry(() => base44.asServiceRole.entities.UserSettings.filter({ page: 'companies' })).catch(() => []);
    const zeyilTypeGroups = {};
    for (const s of userSettings) {
      try {
        if (s.zeyil_type_groups) {
          const parsed = JSON.parse(s.zeyil_type_groups);
          Object.entries(parsed || {}).forEach(([k, v]) => { zeyilTypeGroups[k] = Array.isArray(v) ? v : []; });
        }
      } catch (_) {}
    }

    // Tüm kayıtları çek
    const BATCH = 5000;
    const seen = new Set();
    const records = [];
    const newest = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH));
    for (const r of newest) { if (!seen.has(r.id)) { seen.add(r.id); records.push(r); } }
    if (newest.length === BATCH) {
      await wait(800);
      const oldest = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH));
      for (const r of oldest) { if (!seen.has(r.id)) { seen.add(r.id); records.push(r); } }
    }

    // Hedef: document_type boş olan + extracted_data.police_zeyil_adi dolu olan completed kayıtlar
    const targets = records.filter(r => {
      if (r.document_type) return false;
      if (r.extraction_status !== 'completed') return false;
      const pza = r.extracted_data?.police_zeyil_adi;
      return pza && String(pza).trim() !== '';
    });

    // Kayıt başına ne yapacağımızı hesapla
    const plan = targets.map(r => {
      const pza = r.extracted_data.police_zeyil_adi;
      const mapped = resolveMappedZeyilType(pza, zeyilTypeGroups);
      const finalValue = mapped || pza;
      const isPolice = POLICE_VARIANTS.has(norm(finalValue));
      return {
        id: r.id,
        file_name: r.file_name,
        old_police_zeyil_adi: pza,
        new_police_zeyil_adi: finalValue,
        new_document_type: isPolice ? 'Poliçe' : 'Zeyil',
        new_zeyil_type: isPolice ? null : finalValue,
      };
    });

    if (dryRun) {
      const breakdown = { 'Poliçe': 0, 'Zeyil': 0 };
      for (const p of plan) breakdown[p.new_document_type]++;
      return Response.json({
        dry_run: true,
        target_count: plan.length,
        breakdown,
        samples: plan.slice(0, 15),
      });
    }

    // Bu çağrıda max kadar işle (rate limit'e takılmamak için)
    const planSlice = plan.slice(0, maxToProcess);
    const remaining = Math.max(0, plan.length - planSlice.length);

    // Sıralı uygula (rate limit dostu)
    let updated = 0, failed = 0;
    for (const p of planSlice) {
      try {
        const rec = targets.find(r => r.id === p.id);
        const newData = { ...(rec.extracted_data || {}), police_zeyil_adi: p.new_police_zeyil_adi };
        await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(p.id, {
          extracted_data: newData,
          document_type: p.new_document_type,
          zeyil_type: p.new_zeyil_type,
        }));
        updated++;
        await wait(300); // throttle - rate limit dostu
      } catch (e) {
        failed++;
        console.error(`[BACKFILL] ${p.id} failed:`, e.message);
      }
    }

    return Response.json({
      success: true,
      total_targets: plan.length,
      processed: planSlice.length,
      updated,
      failed,
      remaining,
      done: remaining === 0,
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});