import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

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
      if (page > 200) break; // güvenlik
    }

    const normalize = (s) => String(s || '').trim().toLowerCase().replace(/[/\\]+/g, '/').replace(/\/+$/g, '');

    // Sadece duplicate olarak işaretlenmiş kayıtları analiz et
    const duplicates = all.filter(r => r.extraction_status === 'duplicate');

    // Aynı yol grubunu bul: branch_id + folder_path + file_name
    const pathGroups = new Map();
    for (const r of duplicates) {
      const key = `${r.branch_id || ''}::${normalize(r.folder_path)}::${normalize(r.file_name)}`;
      if (!pathGroups.has(key)) pathGroups.set(key, []);
      pathGroups.get(key).push(r);
    }

    // Bu mükerrer kaydın işaret ettiği orijinal kayıt ile aynı yolda mı?
    const ORIGINAL_ID_RE = /Mükerrer Kayıt:\s*([a-zA-Z0-9_-]+)/;
    const recordMap = new Map(all.map(r => [r.id, r]));

    const samePathAsOriginal = [];
    const differentPathFromOriginal = [];
    const noOriginalFound = [];

    for (const dup of duplicates) {
      const match = String(dup.extraction_error || '').match(ORIGINAL_ID_RE);
      const originalId = match ? match[1] : null;
      const original = originalId ? recordMap.get(originalId) : null;

      if (!original) {
        noOriginalFound.push(dup.id);
        continue;
      }

      const dupKey = `${dup.branch_id || ''}::${normalize(dup.folder_path)}::${normalize(dup.file_name)}`;
      const origKey = `${original.branch_id || ''}::${normalize(original.folder_path)}::${normalize(original.file_name)}`;

      if (dupKey === origKey) {
        samePathAsOriginal.push({
          dup_id: dup.id,
          original_id: original.id,
          path: `${dup.folder_path || ''}\\${dup.file_name || ''}`,
          branch: dup.branch_name,
          file_url_same: dup.file_url === original.file_url
        });
      } else {
        differentPathFromOriginal.push(dup.id);
      }
    }

    return Response.json({
      total_records: all.length,
      total_duplicates: duplicates.length,
      same_path_as_original: samePathAsOriginal.length,
      different_path_from_original: differentPathFromOriginal.length,
      no_original_found: noOriginalFound.length,
      same_path_with_same_url: samePathAsOriginal.filter(x => x.file_url_same).length,
      same_path_with_different_url: samePathAsOriginal.filter(x => !x.file_url_same).length,
      examples: samePathAsOriginal.slice(0, 10)
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});