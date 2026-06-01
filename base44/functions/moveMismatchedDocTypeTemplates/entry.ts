import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, retries = 5) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (e) {
      const status = e?.response?.status || e?.status;
      if (status === 429 && attempt < retries) {
        attempt++;
        await sleep(Math.min(1000 * 2 ** attempt, 8000));
        continue;
      }
      throw e;
    }
  }
}

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const getDocType = (rec) => {
  const raw = String(rec?.document_type || rec?.extracted_data?.police_zeyil_adi || '').trim();
  const n = normalizeText(raw);
  if (!n) return null;
  if (['police', 'policee', 'poliçe'].includes(n)) return 'Poliçe';
  return 'Zeyil';
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const dryRun = body?.dry_run === true;

    // Tüm onaylı şablonların belge türünü number -> docType olarak haritala
    const templates = await withRetry(() => base44.asServiceRole.entities.PolicyTemplate.list('-updated_date', 5000));
    const templateDocTypeByNumber = {};
    for (const t of (templates || [])) {
      if (t.template_number) {
        templateDocTypeByNumber[t.template_number] = getDocType(t);
      }
    }

    const PAGE = 500;
    let skip = 0;
    let scanned = 0;
    let moved = 0;
    const samples = [];

    while (true) {
      const records = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.list('-updated_date', PAGE, skip)
      );
      if (!records || records.length === 0) break;
      scanned += records.length;

      for (const rec of records) {
        const usedTpl = rec.used_template_number;
        if (!usedTpl) continue;

        const recDocType = getDocType(rec);
        const tplDocType = templateDocTypeByNumber[usedTpl];
        if (!recDocType || !tplDocType) continue;

        // Belge türü uyumsuzsa (örn. Zeyil belge -> Poliçe şablonu)
        if (recDocType === tplDocType) continue;
        if (rec.extraction_status === 'pending_template') continue;

        if (samples.length < 30) {
          samples.push({
            file_name: rec.file_name,
            company_name: rec.company_name,
            record_doc_type: recDocType,
            used_template: usedTpl,
            template_doc_type: tplDocType,
          });
        }

        if (!dryRun) {
          await withRetry(() =>
            base44.asServiceRole.entities.PolicyRecord.update(rec.id, {
              extraction_status: 'pending_template',
              used_template_number: null,
              extraction_error: 'Belge türü ile kullanılan şablonun türü uyuşmuyor',
            })
          );
        }
        moved++;
      }

      if (records.length < PAGE) break;
      skip += PAGE;
    }

    return Response.json({
      success: true,
      done: true,
      has_more: false,
      dry_run: dryRun,
      scanned,
      moved,
      samples,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});