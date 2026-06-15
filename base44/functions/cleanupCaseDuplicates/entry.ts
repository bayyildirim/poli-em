import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Dosya adı normalize: harf duyarsız, Türkçe İ/I/ı eşitlenir, .pdf uzantısı atılır
const normName = (name) => {
  if (!name) return '';
  return String(name).trim()
    .replace(/\.pdf$/i, '')
    .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
    .toLocaleLowerCase('tr-TR');
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const dryRun = body.dry_run !== false; // varsayılan: önizleme

    // Tüm kayıtları çek (sayfalı)
    let all = [];
    let skip = 0;
    const PAGE = 1000;
    while (true) {
      const page = await base44.asServiceRole.entities.PolicyRecord.list('created_date', PAGE, skip);
      if (!page || page.length === 0) break;
      all = all.concat(page);
      if (page.length < PAGE) break;
      skip += PAGE;
    }

    // Aynı şube + normalize edilmiş dosya adına göre grupla
    const groups = {};
    for (const r of all) {
      const key = `${r.branch_id || '__none__'}|${normName(r.file_name)}`;
      if (!normName(r.file_name)) continue;
      if (!groups[key]) groups[key] = [];
      groups[key].push(r);
    }

    const toDelete = [];
    const previews = [];
    for (const [key, arr] of Object.entries(groups)) {
      if (arr.length < 2) continue;
      // En eski created_date'i tut, diğerlerini sil
      const sorted = arr.sort((a, b) => new Date(a.created_date) - new Date(b.created_date));
      const keeper = sorted[0];
      const removers = sorted.slice(1);
      previews.push({
        keep: keeper.file_name,
        keep_folder: keeper.folder_path,
        remove: removers.map(r => r.file_name),
      });
      for (const rem of removers) toDelete.push(rem.id);
    }

    if (dryRun) {
      return Response.json({
        dry_run: true,
        total_records: all.length,
        duplicate_groups: previews.length,
        records_to_delete: toDelete.length,
        sample: previews.slice(0, 30),
      });
    }

    let deleted = 0;
    for (const id of toDelete) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.delete(id);
        deleted++;
        await new Promise(res => setTimeout(res, 120));
      } catch (e) {
        console.warn('Silinemedi:', id, e.message);
      }
    }

    return Response.json({
      dry_run: false,
      duplicate_groups: previews.length,
      deleted,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});