import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { company_id, document_title, expected_doc_type } = await req.json();

    const user = await base44.auth.me().catch((e) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    // Şablonlar (ve içlerindeki çıkarılmış veriler) yalnızca adminlere açıktır.
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const result = await checkTemplateMatch(base44, company_id, document_title, expected_doc_type);
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const computeTitleSimilarity = (normA, normB) => {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.9;
  const bigrams = (s) => { const bg = new Set(); for (let i = 0; i < s.length - 1; i++) bg.add(s.substring(i, i + 2)); return bg; };
  const setA = bigrams(normA), setB = bigrams(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const bg of setA) { if (setB.has(bg)) intersection++; }
  return (2 * intersection) / (setA.size + setB.size);
};

const TITLE_SIMILARITY_THRESHOLD = 0.85;

const checkTemplateMatch = async (base44, company_id, document_title, expected_doc_type) => {
  if (!company_id || !document_title) {
    return { hasMatchingTemplate: false, matchedTemplate: null };
  }

  const templates = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.filter({ company_id }, null, 100));
  
  const detectedTitleNorm = normalizeText(document_title);
  let bestSimilarity = 0, matchedTemplate = null;

  for (const tmpl of templates) {
    const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
    if (!tmplTitle || !detectedTitleNorm) continue;
    
    const tmplDocType = tmpl.document_type || (tmpl.template_number?.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
    if (tmplDocType !== expected_doc_type) continue;

    const sim = computeTitleSimilarity(detectedTitleNorm, tmplTitle);
    if (sim >= TITLE_SIMILARITY_THRESHOLD && sim > bestSimilarity) {
       bestSimilarity = sim;
       matchedTemplate = tmpl;
    }
  }

  return { hasMatchingTemplate: !!matchedTemplate, matchedTemplate };
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isRateLimitError = (error) => {
  const message = String(error?.message || '').toLowerCase();
  return error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
};
const withRateLimitRetry = async (operation, maxAttempts = 10) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try { return await operation(); } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === maxAttempts - 1) throw error;
      const delay = Math.min(60000, 3000 * Math.pow(2, attempt)) + Math.random() * 2000;
      await wait(delay);
    }
  }
  throw lastError;
};