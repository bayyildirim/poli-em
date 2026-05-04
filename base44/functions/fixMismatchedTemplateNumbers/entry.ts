import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const computeTitleSimilarity = (normA, normB) => {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.9;
  const bigrams = (s) => {
    const bg = new Set();
    for (let i = 0; i < s.length - 1; i++) bg.add(s.substring(i, i + 2));
    return bg;
  };
  const setA = bigrams(normA);
  const setB = bigrams(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const bg of setA) { if (setB.has(bg)) intersection++; }
  return (2 * intersection) / (setA.size + setB.size);
};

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
      if (!isRateLimitError || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(2000 * (attempt + 1) + Math.random() * 1000);
    }
  }
  throw lastError;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 1. Tüm şablonları çek
    const templates = [];
    let skipT = 0;
    while (true) {
      const batch = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.list(null, 1000, skipT));
      if (batch.length === 0) break;
      templates.push(...batch);
      skipT += 1000;
    }

    const templateMap = new Map(); // template_number -> template objesi
    templates.forEach(t => {
      if (t.template_number) templateMap.set(t.template_number, t);
    });

    // 2. Tüm poliçeleri çek
    let skipR = 0;
    let fixedCount = 0;
    let pendingTemplateCount = 0;
    const fixes = [];
    let totalChecked = 0;

    while (true) {
      const batch = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 1000, skipR));
      if (batch.length === 0) break;
      
      const updatePromises = [];
      
      for (const record of batch) {
        totalChecked++;
        if (!record.used_template_number || !record.company_id) continue;

        const usedTemplate = templateMap.get(record.used_template_number);
        
        const recordDescNorm = normalizeText(record.extracted_data?.description || '');
        const templateDescNorm = usedTemplate ? normalizeText(usedTemplate.extracted_data?.description || '') : '';
        const simToCurrent = usedTemplate ? computeTitleSimilarity(recordDescNorm, templateDescNorm) : 0;
        
        // Eğer şablon yoksa, şirketi uyuşmuyorsa VEYA açıklaması uyuşmuyorsa
        if (!usedTemplate || usedTemplate.company_id !== record.company_id || simToCurrent < 0.80) {
          
          let newTemplateNum = null;
          
          // Bu şirket için uygun şablonu ara
          if (recordDescNorm) {
            const companyTemplates = templates.filter(t => t.company_id === record.company_id);
            let bestSim = 0;
            for (const tmpl of companyTemplates) {
              const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
              const sim = computeTitleSimilarity(recordDescNorm, tmplTitle);
              if (sim >= 0.85 && sim > bestSim) {
                bestSim = sim;
                newTemplateNum = tmpl.template_number;
              }
            }
          }

          if (newTemplateNum) {
            // Doğru şablon bulundu, düzelt
            updatePromises.push(
              () => withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
                used_template_number: newTemplateNum,
                extraction_status: 'completed',
                extraction_error: null
              }))
            );
            fixedCount++;
            fixes.push({ record: record.id, old: record.used_template_number, new: newTemplateNum });
          } else {
            // Doğru şablon bulunamadı, pending_template'e çek
            updatePromises.push(
              () => withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, {
                used_template_number: null,
                extraction_status: 'pending_template',
                extraction_error: `Şablon (${record.used_template_number}) başka bir şirkete ait. Bu şirket için uygun şablon bulunamadı.`
              }))
            );
            pendingTemplateCount++;
          }
        }
      }
      
      // Batch güncellemelerini paralel çalıştır
      if (updatePromises.length > 0) {
        // En fazla 5'erli paralel çalıştır
        for (let i = 0; i < updatePromises.length; i += 5) {
          await Promise.all(updatePromises.slice(i, i + 5).map(f => f()));
          await wait(500); // Rate limit koruması
        }
      }
      
      skipR += 1000;
    }

    return Response.json({
      success: true,
      message: 'Tarama tamamlandı.',
      total_checked: totalChecked,
      fixed_count: fixedCount,
      set_to_pending_template: pendingTemplateCount,
      fixes: fixes.slice(0, 100) // İlk 100 log
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});