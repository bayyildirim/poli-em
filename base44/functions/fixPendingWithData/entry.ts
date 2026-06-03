import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const withRetry = async (fn, attempts = 5) => {
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (e) {
      if (i === attempts - 1) throw e;
      await wait(2000 * (i + 1));
    }
  }
};

// Kaydın gerçekten dolu veri içerip içermediğini kontrol et
const hasRealData = (record) => {
  const data = record.extracted_data || {};
  const keys = Object.keys(data).filter(k => !k.startsWith('_'));
  return keys.some(k => {
    const v = data[k];
    return v != null && v !== '' && v !== 'NULL';
  });
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    let skip = 0;
    const batchSize = 200;
    let fixedCount = 0;
    let checkedCount = 0;

    while (true) {
      const pendingRecords = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter(
          { extraction_status: 'pending' },
          '-updated_date',
          batchSize,
          skip
        )
      );

      if (!pendingRecords || pendingRecords.length === 0) break;

      for (const record of pendingRecords) {
        checkedCount++;
        if (hasRealData(record)) {
          await withRetry(() =>
            base44.asServiceRole.entities.PolicyRecord.update(record.id, {
              extraction_status: 'completed',
              extraction_error: null
            })
          );
          await wait(150);
          fixedCount++;
        }
      }

      if (pendingRecords.length < batchSize) break;
      skip += batchSize;
    }

    console.log(`[FIX] ${checkedCount} pending kayıt kontrol edildi, ${fixedCount} tanesi completed yapıldı.`);
    return Response.json({ success: true, checked: checkedCount, fixed: fixedCount });

  } catch (error) {
    console.error('fixPendingWithData error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});