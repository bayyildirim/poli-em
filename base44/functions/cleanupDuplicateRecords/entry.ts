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

    // Küçük harfle kaydedilenleri GÜNCELLE (aynı adlı kaydlarda en eski olanı orijinal kabul et)
    const updates = [];
    const processedNormalized = new Set();
    
    for (const [normalizedName, records] of groupsByNormalizedName.entries()) {
      if (records.length > 1 && !processedNormalized.has(normalizedName)) {
        processedNormalized.add(normalizedName);
        
        // En eski kaydı bul (en az değişen) — orijinal olarak kabul et
        const oldest = records.sort((a, b) => 
          new Date(a.created_date) - new Date(b.created_date)
        )[0];
        
        // Diğer kayıtları en eski olanın adına dönüştür
        for (const record of records) {
          if (record.id !== oldest.id && record.file_name !== oldest.file_name) {
            updates.push({
              id: record.id,
              old_file_name: record.file_name,
              new_file_name: oldest.file_name
            });
          }
        }
      }
    }

    // Küçük harfli kayıtları güncelle (batch halinde, rate limit'ten kaçınmak için)
    let updatedCount = 0;
    const BATCH_SIZE = 3;
    
    for (let i = 0; i < updates.length; i += BATCH_SIZE) {
      const batch = updates.slice(i, i + BATCH_SIZE);
      
      // Batch'teki tüm updateları paralel yap
      const promises = batch.map(update =>
        base44.asServiceRole.entities.PolicyRecord.update(update.id, {
          file_name: update.new_file_name
        }).then(() => {
          updatedCount++;
          return true;
        }).catch(e => {
          console.error(`Failed to update record ${update.id}:`, e.message);
          return false;
        })
      );
      
      await Promise.all(promises);
      
      // Batch'ler arasında bekle
      if (i + BATCH_SIZE < updates.length) {
        await new Promise(resolve => setTimeout(resolve, 800));
      }
    }

    return Response.json({
      success: true,
      total_updates: updates.length,
      updated_count: updatedCount,
      message: `${updatedCount} küçük harfli kayıt güncellendi`,
      details: updates.slice(0, 10).map(u => ({
        from: u.old_file_name,
        to: u.new_file_name
      }))
    });
  } catch (error) {
    console.error('cleanupDuplicateRecords error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});