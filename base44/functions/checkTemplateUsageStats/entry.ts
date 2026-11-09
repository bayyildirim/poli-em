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

    const allRecords = [];
    let skip = 0;
    const limit = 1000;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip);
      allRecords.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    const stats = {
      total: allRecords.length,
      with_template: 0,
      without_template: 0,
      by_status: {},
      by_company: {}
    };

    allRecords.forEach(record => {
      if (record.used_template_number) {
        stats.with_template++;
      } else {
        stats.without_template++;
      }

      const status = record.extraction_status || 'unknown';
      if (!stats.by_status[status]) {
        stats.by_status[status] = { with: 0, without: 0 };
      }
      if (record.used_template_number) {
        stats.by_status[status].with++;
      } else {
        stats.by_status[status].without++;
      }

      const company = record.company_name || 'Bilinmeyen';
      if (!stats.by_company[company]) {
        stats.by_company[company] = { with: 0, without: 0 };
      }
      if (record.used_template_number) {
        stats.by_company[company].with++;
      } else {
        stats.by_company[company].without++;
      }
    });

    const withoutSample = allRecords.find(r => !r.used_template_number);

    return Response.json({
      success: true,
      stats,
      with_percentage: stats.total > 0 ? ((stats.with_template / stats.total) * 100).toFixed(1) : 0,
      without_percentage: stats.total > 0 ? ((stats.without_template / stats.total) * 100).toFixed(1) : 0,
      sample_without: withoutSample ? {
        file_name: withoutSample.file_name,
        company: withoutSample.company_name,
        status: withoutSample.extraction_status
      } : null
    });
  } catch (error) {
    console.error('[TEMPLATE-STATS] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});