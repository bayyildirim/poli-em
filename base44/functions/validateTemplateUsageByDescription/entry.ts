import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    let skip = 0;
    const limit = 500;
    let batch = [];
    let totalRecords = 0;
    const groupByCompanyDesc = new Map();

    // Stream through all records and aggregate data without keeping full records in memory
    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      totalRecords += batch.length;
      
      for (const record of batch) {
        if (!record.used_template_number || !record.company_id || !record.extracted_data?.description) {
          continue;
        }

        const description = String(record.extracted_data.description).trim().toLowerCase('tr-TR');
        const companyId = record.company_id;
        // Şablonun Zeyil mi Poliçe mi olduğunu belirle (kayıt hatalı eşleşmiş olsa bile)
        const templateDocType = record.used_template_number.includes('-ZEYIL-') ? 'Zeyil' : 'Poliçe';
        const key = `${companyId}|${description}|${templateDocType}`;

        if (!groupByCompanyDesc.has(key)) {
          groupByCompanyDesc.set(key, {
            companyId,
            companyName: record.company_name,
            description: record.extracted_data.description,
            templates: new Set(),
            count: 0,
            sampleRecords: []
          });
        }
        
        const group = groupByCompanyDesc.get(key);
        group.templates.add(record.used_template_number);
        group.count++;
        
        // Keep a small sample of records to show in the UI, to prevent memory bloat
        if (group.sampleRecords.length < 50) {
          group.sampleRecords.push({
            id: record.id,
            file_name: record.file_name,
            used_template_number: record.used_template_number,
            branch_name: record.branch_name
          });
        }
      }
      
      skip += limit;
      // Add a tiny delay to allow GC to run and prevent rate limiting
      await new Promise(r => setTimeout(r, 10));
    } while (batch.length === limit);

    const issues = [];
    for (const group of groupByCompanyDesc.values()) {
      if (group.templates.size > 1) {
        issues.push({
          company_id: group.companyId,
          company_name: group.companyName,
          description: group.description,
          templates: Array.from(group.templates),
          record_count: group.count,
          records: group.sampleRecords
        });
      }
    }

    issues.sort((a, b) => b.record_count - a.record_count);

    return Response.json({
      success: true,
      total_records: totalRecords,
      issue_count: issues.length,
      issues: issues.slice(0, 50)
    });
  } catch (error) {
    console.error('[VALIDATE-TEMPLATE-DESC] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});