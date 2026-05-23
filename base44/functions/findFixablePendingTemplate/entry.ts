import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Türkçe karakter normalize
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

const TITLE_SIMILARITY_THRESHOLD = 0.85;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const applyFix = body.apply === true;

    // pending_template durumundaki tüm kayıtları çek
    const allPending = [];
    let offset = 0;
    while (true) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.filter(
        { extraction_status: 'pending_template' }, '-created_date', 200, offset
      );
      if (!batch || batch.length === 0) break;
      allPending.push(...batch);
      if (batch.length < 200) break;
      offset += 200;
      if (offset > 10000) break;
    }

    // Tüm onaylı şablonları çek
    const allTemplates = [];
    offset = 0;
    while (true) {
      const batch = await base44.asServiceRole.entities.PolicyTemplate.filter(
        {}, '-created_date', 200, offset
      );
      if (!batch || batch.length === 0) break;
      allTemplates.push(...batch);
      if (batch.length < 200) break;
      offset += 200;
      if (offset > 10000) break;
    }

    // Şablonları company_id'ye göre indeksle
    const templatesByCompany = {};
    for (const t of allTemplates) {
      if (!t.company_id) continue;
      if (!templatesByCompany[t.company_id]) templatesByCompany[t.company_id] = [];
      templatesByCompany[t.company_id].push(t);
    }

    const fixable = [];
    const stillNoMatch = [];

    for (const record of allPending) {
      const desc = record.extracted_data?.description;
      if (!desc || !record.company_id) {
        stillNoMatch.push({
          id: record.id, file_name: record.file_name,
          company: record.company_name, reason: !desc ? 'description boş' : 'company_id yok'
        });
        continue;
      }

      const recordDocType = record.document_type || (record.extracted_data?.police_zeyil_adi && normalizeText(record.extracted_data.police_zeyil_adi) === 'police' ? 'Poliçe' : 'Zeyil');
      const recordDescNorm = normalizeText(desc);
      const templates = templatesByCompany[record.company_id] || [];

      let bestMatch = null;
      let bestSim = 0;
      for (const tmpl of templates) {
        const tmplTitle = normalizeText(tmpl.extracted_data?.description || '');
        if (!tmplTitle) continue;
        const tmplDocType = tmpl.document_type || (tmpl.template_number?.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe');
        if (tmplDocType !== recordDocType) continue;

        const sim = computeTitleSimilarity(recordDescNorm, tmplTitle);
        if (sim >= TITLE_SIMILARITY_THRESHOLD && sim > bestSim) {
          bestSim = sim;
          bestMatch = tmpl;
        }
      }

      if (bestMatch) {
        fixable.push({
          id: record.id,
          file_name: record.file_name,
          company: record.company_name,
          description: desc,
          template_number: bestMatch.template_number,
          template_desc: bestMatch.extracted_data?.description,
          similarity: bestSim.toFixed(3)
        });

        if (applyFix) {
          await base44.asServiceRole.entities.PolicyRecord.update(record.id, {
            used_template_number: bestMatch.template_number,
            extraction_status: 'completed',
            extraction_error: null
          });
        }
      } else {
        stillNoMatch.push({
          id: record.id, file_name: record.file_name,
          company: record.company_name, description: desc,
          reason: 'şablon yok'
        });
      }
    }

    return Response.json({
      total_pending_template: allPending.length,
      fixable_count: fixable.length,
      still_no_match_count: stillNoMatch.length,
      applied: applyFix,
      fixable_samples: fixable.slice(0, 10),
      no_match_samples: stillNoMatch.slice(0, 10)
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});