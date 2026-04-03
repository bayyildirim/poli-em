import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const BATCH_SIZE = 25;

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const withRetry = async (fn, retries = 4) => {
  let lastError;

  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!String(error.message || '').toLowerCase().includes('rate limit')) {
        throw error;
      }
      await sleep(1000 * (i + 1));
    }
  }

  throw lastError;
};

const deriveFromValue = (value) => {
  const rawValue = String(value || '').trim();
  const normalized = normalizeText(rawValue);

  if (!rawValue) {
    return { document_type: null, zeyil_type: null };
  }

  if (normalized === 'police' || normalized === 'policee' || normalized === 'policepolice' || normalized === 'policepoliçe') {
    return { document_type: 'Poliçe', zeyil_type: null };
  }

  return { document_type: 'Zeyil', zeyil_type: rawValue };
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    let body = {};

    try {
      body = await req.json();
    } catch (_) {}

    const isInternalCall = body.internal_secret && body.internal_secret === Deno.env.get('AGENT_SECRET_TOKEN');
    const user = isInternalCall ? null : await base44.auth.me();

    if (!isInternalCall && user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const records = await withRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', 1000));
    const remainingRecords = records.filter((record) => {
      const currentValue = record.extracted_data?.police_zeyil_adi;
      const nextValues = deriveFromValue(currentValue);
      const currentDocumentType = record.document_type || null;
      const currentZeyilType = record.zeyil_type || null;
      return currentDocumentType !== nextValues.document_type || currentZeyilType !== nextValues.zeyil_type;
    });

    if (remainingRecords.length === 0) {
      return Response.json({
        success: true,
        updated: 0,
        remaining: 0,
        completed: true
      });
    }

    const batch = remainingRecords.slice(0, BATCH_SIZE);
    let updated = 0;

    for (const record of batch) {
      const currentValue = record.extracted_data?.police_zeyil_adi;
      const nextValues = deriveFromValue(currentValue);
      await withRetry(() => base44.asServiceRole.entities.PolicyRecord.update(record.id, nextValues));
      updated += 1;
      await sleep(250);
    }

    const remaining = Math.max(remainingRecords.length - updated, 0);

    if (remaining > 0) {
      await withRetry(() => base44.asServiceRole.functions.invoke('backfillPolicyDocumentTypes', {
        internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
      }), 2);
    }

    return Response.json({
      success: true,
      updated,
      remaining,
      completed: remaining === 0
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});