import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function retry(fn, maxRetries = 6, initialDelay = 1000) {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      return await fn();
    } catch (e) {
      if (e?.response?.status === 429 || e?.status === 429) {
        attempt++;
        await wait(initialDelay * Math.pow(2, attempt) + Math.random() * 1000);
      } else {
        throw e;
      }
    }
  }
  throw new Error('Rate limit exceeded after retries');
}

const normDesc = (d) => String(d || '').trim().toLocaleLowerCase('tr-TR');

// Uygulamanın PolicyDetailModal'daki normalizeText mantığıyla birebir aynı:
// Türkçe karakterleri sadeleştir + harf/rakam dışını temizle.
const strongNorm = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const dryRun = Boolean(body.dry_run);
    const maxUpdates = body.max_updates || 25;
    // requeueUnmatched: eşlenecek geçerli şablonu olmayan SBL kayıtlarını
    // used_template_number'ı temizleyerek pending_template durumuna al
    const requeueUnmatched = Boolean(body.requeue_unmatched);
    // rematchPending: daha önce pending_template'e atılan kayıtları
    // uygulamayla aynı (güçlü) normalize mantığıyla geçerli şablonlara yeniden eşle
    const rematchPending = Boolean(body.rematch_pending);

    if (rematchPending) {
      // Geçerli şablonları güçlü-normalize anahtarla yükle: company_id|strongDesc|docType
      const tmplMap = new Map();
      let skT = 0;
      while (true) {
        const batch = await retry(() => base44.asServiceRole.entities.PolicyTemplate.list(null, 1000, skT));
        if (batch.length === 0) break;
        for (const t of batch) {
          if (!t.template_number || String(t.template_number).startsWith('SBL')) continue;
          const desc = strongNorm(t.extracted_data?.description);
          if (!t.company_id || !desc) continue;
          const docType = t.document_type || '';
          const key = `${t.company_id}|${desc}|${docType}`;
          if (!tmplMap.has(key)) tmplMap.set(key, t.template_number);
          // belge türü bilinmeyen kayıtlar için docType'sız anahtar da tut
          const keyNoDoc = `${t.company_id}|${desc}`;
          if (!tmplMap.has(keyNoDoc)) tmplMap.set(keyNoDoc, t.template_number);
        }
        skT += 1000;
      }

      let matched = 0;
      let stillUnmatched = 0;
      const batch = await retry(() => base44.asServiceRole.entities.PolicyRecord.filter(
        { extraction_status: 'pending_template' }, '-created_date', maxUpdates, 0
      ));
      for (const r of batch) {
        const desc = strongNorm(r.extracted_data?.description);
        const docType = r.document_type || '';
        const replacement = tmplMap.get(`${r.company_id}|${desc}|${docType}`)
          || tmplMap.get(`${r.company_id}|${desc}`);
        if (replacement) {
          if (!dryRun) {
            await retry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
              used_template_number: replacement,
              extraction_status: 'completed',
              extraction_error: null
            }));
            await wait(150);
          }
          matched++;
        } else {
          stillUnmatched++;
        }
      }
      const remaining = await retry(() => base44.asServiceRole.entities.PolicyRecord.filter(
        { extraction_status: 'pending_template' }, '-created_date', 1, 0
      ));
      return Response.json({
        success: true,
        mode: 'rematch_pending',
        matched,
        still_unmatched_in_batch: stillUnmatched,
        has_more: remaining.length > matched
      });
    }

    if (requeueUnmatched) {
      let requeued = 0;
      const batch = await retry(() => base44.asServiceRole.entities.PolicyRecord.filter(
        { used_template_number: { $regex: '^SBL' } }, '-created_date', maxUpdates, 0
      ));
      for (const r of batch) {
        await retry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          used_template_number: null,
          extraction_status: 'pending_template'
        }));
        requeued++;
        await wait(150);
      }
      const remaining = await retry(() => base44.asServiceRole.entities.PolicyRecord.filter(
        { used_template_number: { $regex: '^SBL' } }, '-created_date', 1, 0
      ));
      return Response.json({
        success: true,
        mode: 'requeue',
        requeued,
        has_more: remaining.length > 0
      });
    }

    // 1. Mevcut (geçerli) tüm template'leri yükle. company_id|description -> template_number
    // SBL ile başlayan template artık DB'de yok; sadece geçerli olanları eşleme için kullanırız.
    const validMap = new Map();
    let skipT = 0;
    while (true) {
      const batch = await retry(() => base44.asServiceRole.entities.PolicyTemplate.list(null, 1000, skipT));
      if (batch.length === 0) break;
      for (const t of batch) {
        if (!t.template_number || String(t.template_number).startsWith('SBL')) continue;
        const desc = normDesc(t.extracted_data?.description);
        if (!t.company_id || !desc) continue;
        const key = `${t.company_id}|${desc}`;
        // İlk geçerli template'i tut
        if (!validMap.has(key)) validMap.set(key, t.template_number);
      }
      skipT += 1000;
    }

    // 2. SBL referanslı kayıtları bul ve düzelt
    let updated = 0;
    let unmatched = 0;
    let scanned = 0;
    const unmatchedSamples = [];

    let skipR = 0;
    const limit = 500;
    while (true) {
      const batch = await retry(() => base44.asServiceRole.entities.PolicyRecord.filter(
        { used_template_number: { $regex: '^SBL' } }, '-created_date', limit, skipR
      ));
      if (batch.length === 0) break;
      scanned += batch.length;

      for (const r of batch) {
        const desc = normDesc(r.extracted_data?.description);
        const key = `${r.company_id}|${desc}`;
        const replacement = validMap.get(key);

        if (replacement) {
          if (!dryRun) {
            await retry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, { used_template_number: replacement }));
            await wait(150);
          }
          updated++;
          if (!dryRun && updated >= maxUpdates) {
            return Response.json({
              success: true,
              done: false,
              has_more: true,
              dry_run: dryRun,
              updated_records: updated,
              unmatched,
              message: `${updated} kayıt güncellendi, devam edilmeli.`
            });
          }
        } else {
          unmatched++;
          if (unmatchedSamples.length < 20) {
            unmatchedSamples.push({
              file_name: r.file_name,
              company_name: r.company_name,
              used_template_number: r.used_template_number,
              description: r.extracted_data?.description
            });
          }
        }
      }
      // Güncellenenler artık SBL ile başlamadığı için skip ilerletmiyoruz (filtre küçülür)
      if (dryRun) {
        skipR += limit;
      }
    }

    return Response.json({
      success: true,
      done: true,
      has_more: false,
      dry_run: dryRun,
      scanned,
      updated_records: updated,
      unmatched,
      unmatched_samples: unmatchedSamples
    });
  } catch (error) {
    console.error('[cleanupSblTemplateRefs]', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});