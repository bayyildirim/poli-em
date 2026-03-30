import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeFilename = (name) => {
  if (!name) return '';
  return name.trim().toLowerCase();
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Tüm kayıtları al
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list(null, 10000) || [];
    
    // Normalize adlara göre grup oluştur
    const groupsByNormalizedName = new Map();
    
    allRecords.forEach(record => {
      const normalizedName = normalizeFilename(record.file_name);
      if (!groupsByNormalizedName.has(normalizedName)) {
        groupsByNormalizedName.set(normalizedName, []);
      }
      groupsByNormalizedName.get(normalizedName).push(record);
    });

    // Duplicate kayıtları bul (aynı normalized adla 2+ kayıt)
    const duplicates = [];
    for (const [normalizedName, records] of groupsByNormalizedName.entries()) {
      if (records.length > 1) {
        // En eski olanı tut, diğerlerini sil
        const sorted = records.sort((a, b) => 
          new Date(a.created_date) - new Date(b.created_date)
        );
        
        for (let i = 1; i < sorted.length; i++) {
          duplicates.push({
            id: sorted[i].id,
            file_name: sorted[i].file_name,
            created_date: sorted[i].created_date,
            keep_id: sorted[0].id,
            keep_file_name: sorted[0].file_name
          });
        }
      }
    }

    // Duplicate kayıtları sil
    let deletedCount = 0;
    for (const dup of duplicates) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.delete(dup.id);
        deletedCount++;
      } catch (e) {
        console.error(`Failed to delete duplicate ${dup.id}:`, e.message);
      }
    }

    return Response.json({
      success: true,
      total_duplicates_found: duplicates.length,
      deleted_count: deletedCount,
      message: `${deletedCount} duplicate kayıt silindi`
    });
  } catch (error) {
    console.error('cleanupDuplicateRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});