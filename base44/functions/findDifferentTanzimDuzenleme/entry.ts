import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 4) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      await wait(1500 * (attempt + 1));
    }
  }
  throw lastError;
};

const normalizeDate = (val) => {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  // Sadece YYYY-MM-DD kısmını al (saat varsa kes)
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  // DD/MM/YYYY → YYYY-MM-DD
  const m2 = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m2) return `${m2[3]}-${m2[2]}-${m2[1]}`;
  return s;
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const BATCH = 5000;
    const newestFirst = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.list('-created_date', BATCH)
    );
    const seen = new Set();
    const records = [];
    for (const r of newestFirst) {
      if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
    }
    if (newestFirst.length === BATCH) {
      await wait(800);
      const oldestFirst = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.list('created_date', BATCH)
      );
      for (const r of oldestFirst) {
        if (!seen.has(r.id)) { seen.add(r.id); records.push(r); }
      }
    }

    const different = [];
    for (const r of records) {
      const d = r.extracted_data || {};
      const tanzim = normalizeDate(d.tanzim_tarihi);
      const duzenleme = normalizeDate(d['düzenleme_tarihi'] || d['duzenleme_tarihi']);
      if (tanzim && duzenleme && tanzim !== duzenleme) {
        different.push({
          id: r.id,
          file_name: r.file_name,
          company_name: r.company_name,
          branch_name: r.branch_name,
          policy_type_name: r.policy_type_name,
          tanzim_tarihi: d.tanzim_tarihi,
          duzenleme_tarihi: d['düzenleme_tarihi'] || d['duzenleme_tarihi'],
          baslangic_tarihi: d.baslangic_tarihi,
          police_no: d.police_no,
          file_url: r.file_url,
        });
      }
    }

    return Response.json({
      success: true,
      total_records: records.length,
      different_count: different.length,
      records: different.slice(0, 100),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});