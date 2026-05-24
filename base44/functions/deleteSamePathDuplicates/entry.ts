import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = body.dry_run !== false ? false : false; // varsayılan: gerçek silme
    const executeDelete = body.execute === true;

    // Tüm kayıtları sayfalı çek
    const all = [];
    let page = 1;
    const pageSize = 500;
    while (true) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', pageSize, (page - 1) * pageSize);
      if (!batch || batch.length === 0) break;
      all.push(...batch);
      if (batch.length < pageSize) break;
      page++;
      if (page > 200) break;
    }

    const normalize = (s) => String(s || '').trim().toLowerCase().replace(/[/\\]+/g, '/').replace(/\/+$/g, '');
    const ORIGINAL_ID_RE = /Mükerrer Kayıt:\s*([a-zA-Z0-9_-]+)/;
    const recordMap = new Map(all.map(r => [r.id, r]));

    const duplicates = all.filter(r => r.extraction_status === 'duplicate');
    const toDelete = [];

    for (const dup of duplicates) {
      const match = String(dup.extraction_error || '').match(ORIGINAL_ID_RE);
      const originalId = match ? match[1] : null;
      const original = originalId ? recordMap.get(originalId) : null;
      if (!original) continue;

      const dupKey = `${dup.branch_id || ''}::${normalize(dup.folder_path)}::${normalize(dup.file_name)}`;
      const origKey = `${original.branch_id || ''}::${normalize(original.folder_path)}::${normalize(original.file_name)}`;

      if (dupKey === origKey) {
        toDelete.push({
          id: dup.id,
          original_id: original.id,
          path: `${dup.folder_path || ''}\\${dup.file_name || ''}`,
          branch: dup.branch_name
        });
      }
    }

    if (!executeDelete) {
      return Response.json({
        dry_run: true,
        will_delete_count: toDelete.length,
        message: `Silmek için { "execute": true } payload'u ile tekrar çağırın.`,
        preview: toDelete.slice(0, 10)
      });
    }

    // Gerçek silme
    let deleted = 0;
    const errors = [];
    for (const item of toDelete) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.delete(item.id);
        deleted++;
      } catch (e) {
        errors.push({ id: item.id, error: e.message });
      }
    }

    return Response.json({
      executed: true,
      deleted_count: deleted,
      error_count: errors.length,
      errors: errors.slice(0, 10)
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});