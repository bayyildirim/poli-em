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

    // Küçük harfle kaydedilenleri GÜNCELLE (orijinal büyük harfe dönüştür)
    const updates = [];
    for (const record of allRecords) {
      const normalizedName = normalizeFilename(record.file_name);
      // Eğer file_name küçük harf ise update et
      if (record.file_name === normalizedName && normalizedName.length > 0) {
        // Bu küçük harf kaydı — güncelleme gerekli
        // Aynı normalized ad için başka orijinal (büyük harf) kaydı var mı?
        const otherRecords = allRecords.filter(r => 
          normalizeFilename(r.file_name) === normalizedName && 
          r.id !== record.id &&
          r.file_name !== normalizeFilename(r.file_name)
        );
        
        if (otherRecords.length > 0) {
          // Orijinal büyük harf kaydı var — o adını kullan
          const originalFileName = otherRecords[0].file_name;
          updates.push({
            id: record.id,
            old_file_name: record.file_name,
            new_file_name: originalFileName
          });
        } else {
          // Orijinal kaydı yok — büyük harfe dönüştür (ilk harf)
          const uppercasedName = normalizedName.charAt(0).toUpperCase() + normalizedName.slice(1);
          updates.push({
            id: record.id,
            old_file_name: record.file_name,
            new_file_name: uppercasedName
          });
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