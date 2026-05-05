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

    const templates = [];
    let skip = 0;
    while (true) {
      const batch = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.list(null, 1000, skip));
      if (batch.length === 0) break;
      templates.push(...batch);
      skip += 1000;
    }

    // Oluşturulma tarihine göre sırala
    templates.sort((a, b) => new Date(a.created_date || 0) - new Date(b.created_date || 0));

    const oldToNewMap = new Map();
    const updateTemplatePromises = [];

    const companiesBatch = await withRateLimitRetry(() => base44.asServiceRole.entities.Company.list(null, 1000));
    const companyMap = new Map();
    companiesBatch.forEach(c => companyMap.set(c.id, c.code));

    const normalizePrefix = (companyId, companyName, isZeyil, policyTypeName) => {
      let basePrefix = 'SBL';
      const companyCode = companyMap.get(companyId);
      
      if (companyCode) {
        let str = String(companyCode).toLocaleUpperCase('tr-TR');
        str = str.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
        basePrefix = str.replace(/[^A-Z0-9]/g, '');
      } else if (companyName) {
        let str = String(companyName).toLocaleUpperCase('tr-TR');
        str = str.replace(/SİGORTA/g, '').replace(/ANONİM/g, '').replace(/ŞİRKETİ/g, '').replace(/A\.Ş\./g, '').replace(/ AŞ/g, '').trim();
        str = str.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
        const firstWord = str.split(' ')[0].replace(/[^A-Z0-9]/g, '');
        basePrefix = firstWord.substring(0, 10) || 'SBL';
      }

      let typePrefix = '';
      if (policyTypeName) {
        let typeStr = String(policyTypeName).toLocaleUpperCase('tr-TR');
        typeStr = typeStr.replace(/ SİGORTASI/g, '').replace(/ POLİÇESİ/g, '').trim();
        typeStr = typeStr.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
        typePrefix = typeStr.split(' ')[0].replace(/[^A-Z0-9]/g, '').substring(0, 10);
      }

      const parts = [basePrefix];
      if (typePrefix) parts.push(typePrefix);
      if (isZeyil) parts.push('ZEYIL');
      
      return parts.join('-');
    };

    const companyCounters = new Map();

    // Şablonlara yeni numara ata
    for (let i = 0; i < templates.length; i++) {
      const t = templates[i];
      const isZeyil = t.document_type === 'Zeyil' || (String(t.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') !== 'poliçe' && t.document_type !== 'Poliçe');
      const prefix = normalizePrefix(t.company_id, t.company_name, isZeyil, t.policy_type_name);
      
      const currentCount = companyCounters.get(prefix) || 0;
      companyCounters.set(prefix, currentCount + 1);
      
      const newNum = `${prefix}-${String(currentCount + 1).padStart(3, '0')}`;
      
      if (t.template_number !== newNum) {
        if (t.template_number) {
          oldToNewMap.set(t.template_number, newNum);
        }
        updateTemplatePromises.push(async () => {
          await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.update(t.id, { template_number: `TEMP-${newNum}` }));
        });
      }
    }

    // Phase 1: Temp numaralara çek
    for (let i = 0; i < updateTemplatePromises.length; i += 5) {
      await Promise.all(updateTemplatePromises.slice(i, i + 5).map(f => f()));
    }

    // Phase 2: Final numaralara çek
    const finalizePromises = [];
    const finalizeCounters = new Map();
    for (let i = 0; i < templates.length; i++) {
      const t = templates[i];
      const isZeyil = t.document_type === 'Zeyil' || (String(t.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') !== 'poliçe' && t.document_type !== 'Poliçe');
      const prefix = normalizePrefix(t.company_id, t.company_name, isZeyil, t.policy_type_name);
      
      const currentCount = finalizeCounters.get(prefix) || 0;
      finalizeCounters.set(prefix, currentCount + 1);
      
      const newNum = `${prefix}-${String(currentCount + 1).padStart(3, '0')}`;
      
      if (t.template_number !== newNum) {
        finalizePromises.push(async () => {
          await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyTemplate.update(t.id, { template_number: newNum }));
        });
      }
    }

    for (let i = 0; i < finalizePromises.length; i += 5) {
      await Promise.all(finalizePromises.slice(i, i + 5).map(f => f()));
    }

    let updatedRecords = 0;
    let skipR = 0;

    // Tüm poliçeleri kontrol edip güncelle
    while (true) {
      const batch = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.list(null, 1000, skipR));
      if (batch.length === 0) break;
      
      const recordUpdates = [];
      for (const r of batch) {
        if (r.used_template_number && oldToNewMap.has(r.used_template_number)) {
          recordUpdates.push(
            withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.update(r.id, {
              used_template_number: oldToNewMap.get(r.used_template_number)
            }))
          );
          updatedRecords++;
        }
      }

      for (let i = 0; i < recordUpdates.length; i += 10) {
        await Promise.all(recordUpdates.slice(i, i + 10));
      }

      skipR += 1000;
    }

    return Response.json({ success: true, updated_templates: updateTemplatePromises.length, updated_records: updatedRecords });

  } catch (error) {
    console.error(error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});