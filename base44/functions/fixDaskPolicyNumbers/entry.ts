import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (err) => String(err?.message || '').toLowerCase().includes('rate limit') || err?.status === 429;

const withRateLimitRetry = async (operation, maxAttempts = 5) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try { return await operation(); } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) throw error;
      await wait(Math.min(30000, 3000 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
};

const normalizeText = (val = '') => String(val).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

// DASK poliçelerinde "DASK Poliçe No" yerine sigorta şirketinin kendi poliçe
// numarasını çıkarır. Toplu (batch) çalışır — tekrar tekrar çağrılabilir.
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const batchSize = body.batch_size || 15;
  const pendingIds = Array.isArray(body._pending_ids) ? body._pending_ids : null;
  const dryRun = body.dry_run === true;

  try {
    let targetIds = pendingIds;

    // İlk çağrı: tüm DASK kayıtlarını bul
    if (!targetIds) {
      const allRecords = await base44.asServiceRole.entities.PolicyRecord.list(null, 100000);
      const daskRecords = allRecords.filter(r => {
        const typeNorm = normalizeText(r.policy_type_name || '');
        const descNorm = normalizeText(r.extracted_data?.description || '');
        return typeNorm.includes('dask') || descNorm.includes('zorunludeprem') || descNorm.includes('dask');
      }).filter(r => r.file_url); // PDF'i olmayanları atla
      targetIds = daskRecords.map(r => r.id);
    }

    if (targetIds.length === 0) {
      return Response.json({ done: true, message: 'Güncellenecek DASK kaydı bulunamadı.', updated: 0 });
    }

    if (dryRun) {
      return Response.json({ done: true, dry_run: true, total_dask_records: targetIds.length });
    }

    const batch = targetIds.slice(0, batchSize);
    const remaining = targetIds.slice(batchSize);
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const id of batch) {
      try {
        const recList = await base44.asServiceRole.entities.PolicyRecord.filter({ id }, null, 1);
        const record = recList[0];
        if (!record || !record.file_url) { skipped++; continue; }

        const result = await withRateLimitRetry(() =>
          base44.asServiceRole.integrations.Core.InvokeLLM({
            prompt: `Bu bir DASK / Zorunlu Deprem Sigortası poliçesidir. Belgede İKİ farklı poliçe numarası olabilir:\n1) "DASK Poliçe No" (DASK kurumunun numarası)\n2) Sigorta şirketinin kendi poliçe numarası ("Poliçe No", "Sigorta Şirketi Poliçe No" vb.)\n\n⚠️ SADECE sigorta şirketinin kendi poliçe numarasını çıkar. DASK Poliçe No'yu ASLA verme.\n\nSadece rakamları ve çizgileri koru, başında sıfır varsa koru.`,
            file_urls: [record.file_url],
            model: 'gemini_3_flash',
            response_json_schema: {
              type: 'object',
              properties: {
                sirket_police_no: { type: 'string', description: 'Sigorta şirketinin kendi poliçe numarası (DASK poliçe no DEĞİL)' }
              }
            }
          })
        );

        const newNo = String(result?.sirket_police_no || '').trim();
        if (!newNo || newNo.toUpperCase() === 'NULL') { skipped++; continue; }

        const currentNo = String(record.extracted_data?.police_no || '').trim();
        if (currentNo === newNo) { skipped++; continue; }

        const newData = { ...(record.extracted_data || {}), police_no: newNo };
        await withRateLimitRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.update(id, { extracted_data: newData })
        );
        updated++;
        await wait(300);
      } catch (e) {
        errors.push(`${id}: ${e.message}`);
      }
    }

    return Response.json({
      done: remaining.length === 0,
      updated,
      skipped,
      errors: errors.slice(0, 10),
      remaining: remaining.length,
      _pending_ids: remaining.length > 0 ? remaining : undefined,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});