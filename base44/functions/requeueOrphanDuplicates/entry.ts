import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const ORIGINAL_ID_RE = /Mükerrer Kayıt:\s*([a-zA-Z0-9_-]+)/;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = body.dry_run === true;

    // Tüm kayıtları yükle (paginated)
    const allRecords = [];
    let skip = 0;
    const limit = 500;
    while (true) {
      const page = await base44.asServiceRole.entities.PolicyRecord.list(null, limit, skip);
      if (!page || page.length === 0) break;
      allRecords.push(...page);
      if (page.length < limit) break;
      skip += limit;
    }

    const idSet = new Set(allRecords.map(r => r.id));
    const duplicates = allRecords.filter(r => r.extraction_status === 'duplicate');

    // Yetim mükerrerler: extraction_error içinde ID var ama o ID artık DB'de yok
    const orphans = duplicates.filter(r => {
      const match = String(r.extraction_error || '').match(ORIGINAL_ID_RE);
      if (!match) return false;
      const originalId = match[1];
      return !idSet.has(originalId);
    });

    if (dryRun) {
      return Response.json({
        success: true,
        dry_run: true,
        total_duplicates: duplicates.length,
        orphan_count: orphans.length,
        sample: orphans.slice(0, 5).map(r => ({
          id: r.id,
          file_name: r.file_name,
          branch_name: r.branch_name,
          extraction_error: r.extraction_error,
        })),
      });
    }

    let requeued = 0;
    let failed = 0;
    for (const r of orphans) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          extraction_status: 'pending',
          extraction_error: null,
        });
        requeued++;
      } catch (e) {
        failed++;
        console.error(`Failed to requeue ${r.id}:`, e.message);
      }
    }

    return Response.json({
      success: true,
      total_duplicates: duplicates.length,
      orphan_count: orphans.length,
      requeued,
      failed,
    });
  } catch (error) {
    console.error('requeueOrphanDuplicates error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});