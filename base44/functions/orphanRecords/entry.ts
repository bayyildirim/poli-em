// orphanRecords: Watcher'ın disk raporunda "sunucuda var, diskte yok" olarak işaretlediği
// (orphan) kayıtları listeler ve admin onayıyla tek tek / toplu siler.
// Otomatik silme YOKTUR — silme yalnızca kullanıcı isteğiyle çalışır.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const action = body.action || 'list';

    const setting = (await base44.asServiceRole.entities.AppSettings.filter({ key: 'orphan_files' }))?.[0];
    let listed = [];
    try {
      listed = setting?.value ? JSON.parse(setting.value) : [];
    } catch {
      listed = [];
    }
    if (!Array.isArray(listed)) listed = [];

    if (action === 'delete') {
      const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean) : [];
      if (ids.length === 0) return Response.json({ error: 'ids is required' }, { status: 400 });
      if (ids.length > 500) return Response.json({ error: 'En fazla 500 kayıt silinebilir' }, { status: 400 });

      const result = await base44.asServiceRole.entities.PolicyRecord.deleteMany({ id: { $in: ids } });
      const remaining = listed.filter((o) => !ids.includes(o.id));
      if (setting) {
        await base44.asServiceRole.entities.AppSettings.update(setting.id, { value: JSON.stringify(remaining) });
      }
      return Response.json({ deleted: result?.deleted ?? ids.length, remaining: remaining.length });
    }

    const ids = listed.map((o) => o.id).filter(Boolean);
    if (ids.length === 0) return Response.json({ records: [], total: 0 });

    const chunks = [];
    for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
    const pages = await Promise.all(
      chunks.map((c) => base44.asServiceRole.entities.PolicyRecord.filter({ id: { $in: c } }, { limit: 150 }))
    );

    const byId = new Map();
    pages.forEach((p) => (p?.items || []).forEach((r) => byId.set(r.id, r)));

    // Dosya adı değişmiş olabilir: aynı numaralı (örn. 006A) kayıt sistemde var mı?
    const normName = (n) => String(n || '')
      .toLowerCase()
      .replace(/\.pdf$/i, '')
      .replace(/\s*\(\d+\)\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const prefixOf = (n) => (String(n || '').match(/^(\d{3}[A-Za-z]?)/) || [])[1]?.toUpperCase() || '';

    const matches = new Map();
    const targets = listed
      .map((o) => byId.get(o.id))
      .filter((r) => r && prefixOf(r.file_name));

    for (let i = 0; i < targets.length; i += 10) {
      const batch = targets.slice(i, i + 10);
      await Promise.all(batch.map(async (r) => {
        const query = { file_name: { $regex: `^${prefixOf(r.file_name)}` } };
        if (r.branch_id) query.branch_id = r.branch_id;
        const res = await base44.asServiceRole.entities.PolicyRecord.filter(query, { limit: 20 }).catch(() => null);
        const items = (res?.items || []).filter((c) => c.id !== r.id);
        if (items.length === 0) return;
        const exact = items.find((c) => normName(c.file_name) === normName(r.file_name));
        const pick = exact || (items.length === 1 ? items[0] : null);
        if (pick) {
          matches.set(r.id, {
            id: pick.id,
            file_name: pick.file_name || '',
            extraction_status: pick.extraction_status || '',
            match_type: exact ? 'renamed' : 'same_number',
          });
        }
      }));
    }

    const records = listed
      .map((o) => {
        const r = byId.get(o.id);
        if (!r) return null;
        return {
          id: r.id,
          file_name: r.file_name || o.file_name || '',
          branch_name: r.branch_name || o.branch_name || '',
          folder_path: r.folder_path || o.folder_path || '',
          company_name: r.company_name || '',
          extraction_status: r.extraction_status || '',
          created_date: r.created_date || '',
          replaced_by: matches.get(r.id) || null,
        };
      })
      .filter(Boolean);

    return Response.json({ records, total: records.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});