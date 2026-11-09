import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const withRateLimitRetry = async (operation, maxAttempts = 8) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const message = String(error?.message || '').toLowerCase();
      const isRateLimitError = error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
      if (!isRateLimitError || attempt === maxAttempts - 1) throw error;
      await wait(1500 * (attempt + 1) + Math.random() * 500);
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    
    // We already know the bad template numbers
    const targetNumbers = ["DOGA-010", "SBL-260", "SBL-009"];
    let updatedRecords = 0;

    for (const badNum of targetNumbers) {
        let skip = 0;
        while (true) {
          const batch = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.filter({ used_template_number: badNum }, null, 100, skip));
          if (batch.length === 0) break;
          
          for (const r of batch) {
             await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
               used_template_number: null
             }));
             updatedRecords++;
             await wait(100); // Küçük bir bekleme süresi
          }
          
          skip += 100;
        }
    }
    
    return Response.json({ success: true, removed_invalid_refs: updatedRecords });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});