import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeFilename = (name) => {
  if (!name) return '';
  return name.trim().toLowerCase();
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const listWithPagination = async (base44) => {
  const allRecords = [];
  const pageSize = 500;
  let skip = 0;
  let hasMore = true;

  while (hasMore) {
    try {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list(null, pageSize, skip) || [];
      if (batch.length === 0) {
        hasMore = false;
      } else {
        allRecords.push(...batch);
        skip += pageSize;
        // Page arası delay
        await wait(1000);
      }
    } catch (error) {
      if (error.status === 429 || String(error.message).includes('Rate limit')) {
        console.warn(`Rate limit, 3s beklenip yeniden denenecek`);
        await wait(3000);
        continue;
      }
      throw error;
    }
  }

  return allRecords;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Tüm kayıtları al (pagination ile)
    const allRecords = await listWithPagination(base44);
    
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

    // Küçük harfli kayıtları güncelle (sequential, throttle ile)
    let updatedCount = 0;
    
    for (const update of updates) {
      try {
        await base44.asServiceRole.entities.PolicyRecord.update(update.id, {
          file_name: update.new_file_name
        });
        updatedCount++;
      } catch (e) {
        console.error(`Failed to update record ${update.id}:`, e.message);
      }
      
      // Her update'ten sonra bekle (rate limit'ten kaçın)
      await new Promise(resolve => setTimeout(resolve, 200));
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