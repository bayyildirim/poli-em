import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const allRecords = [];
    let skip = 0;
    const limit = 1000;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      allRecords.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    // Şirket + Açıklama + Şablon kombinasyonunu kontrol et
    const templateMap = new Map();
    const issues = [];

    for (const record of allRecords) {
      if (!record.used_template_number || !record.company_id || !record.extracted_data?.description) {
        continue;
      }

      const description = String(record.extracted_data.description).trim().toLowerCase('tr-TR');
      const companyId = record.company_id;
      const template = record.used_template_number;

      const key = `${companyId}|${description}|${template}`;
      
      if (!templateMap.has(key)) {
        templateMap.set(key, []);
      }
      templateMap.get(key).push(record);
    }

    // Aynı açıklama + şirket ama farklı şablon numarası olanları bul
    const groupByCompanyDesc = new Map();
    for (const record of allRecords) {
      if (!record.used_template_number || !record.company_id || !record.extracted_data?.description) {
        continue;
      }

      const description = String(record.extracted_data.description).trim().toLowerCase('tr-TR');
      const companyId = record.company_id;
      const key = `${companyId}|${description}`;

      if (!groupByCompanyDesc.has(key)) {
        groupByCompanyDesc.set(key, new Set());
      }
      groupByCompanyDesc.get(key).add(record.used_template_number);
    }

    // Farklı şablonları kullanan grubu bul
    for (const [key, templates] of groupByCompanyDesc.entries()) {
      if (templates.size > 1) {
        const [companyId, description] = key.split('|');
        const affectedRecords = allRecords.filter(r => 
          r.company_id === companyId && 
          r.extracted_data?.description?.trim().toLowerCase('tr-TR') === description &&
          r.used_template_number
        );

        issues.push({
          company_id: companyId,
          company_name: affectedRecords[0]?.company_name,
          description,
          templates: Array.from(templates),
          record_count: affectedRecords.length,
          records: affectedRecords.map(r => ({
            id: r.id,
            file_name: r.file_name,
            used_template_number: r.used_template_number,
            branch_name: r.branch_name
          }))
        });
      }
    }

    issues.sort((a, b) => b.record_count - a.record_count);

    return Response.json({
      success: true,
      total_records: allRecords.length,
      issue_count: issues.length,
      issues: issues.slice(0, 50)
    });
  } catch (error) {
    console.error('[VALIDATE-TEMPLATE-DESC] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});