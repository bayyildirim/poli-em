import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const toTitleCase = (name) => {
  if (!name) return '';
  return name
    .trim()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  return error?.status === 429 || String(error?.message || '').includes('Rate limit');
};

const withRetry = async (operation, label, maxAttempts = 3) => {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) throw error;
      const delay = 2000 * Math.pow(2, attempt);
      console.warn(`${label} rate limit, ${delay}ms beklenip yeniden denenecek`);
      await wait(delay);
    }
  }
};

const listWithPagination = async (base44) => {
  const allRecords = [];
  const pageSize = 100;
  let skip = 0;
  let hasMore = true;

  while (hasMore) {
    const batch = await withRetry(
      () => base44.asServiceRole.entities.PolicyRecord.list(null, pageSize, skip),
      'Fetch batch'
    ) || [];
    
    if (batch.length === 0) {
      hasMore = false;
    } else {
      allRecords.push(...batch);
      skip += pageSize;
      await wait(500);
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
    
    // Tüm kayıtları Title Case'e dönüştür
    const updates = [];
    
    for (const record of allRecords) {
      const titleCaseName = toTitleCase(record.file_name);
      if (record.file_name !== titleCaseName) {
        updates.push({
          id: record.id,
          old_file_name: record.file_name,
          new_file_name: titleCaseName
        });
      }
    }

    // Dosya adlarını Title Case'e güncelle (sequential, throttle ile)
    let updatedCount = 0;
    
    for (const update of updates) {
      try {
        await withRetry(
          () => base44.asServiceRole.entities.PolicyRecord.update(update.id, {
            file_name: update.new_file_name
          }),
          `Update record ${update.id}`
        );
        updatedCount++;
      } catch (e) {
        console.error(`Failed to update record ${update.id}:`, e.message);
      }
      
      // Her update'ten sonra bekle (rate limit'ten kaçın)
      await wait(300);
    }

    return Response.json({
      success: true,
      total_updates: updates.length,
      updated_count: updatedCount,
      message: `${updatedCount} dosya adı Title Case'e dönüştürüldü`,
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