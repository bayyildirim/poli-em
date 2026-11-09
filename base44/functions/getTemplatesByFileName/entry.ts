import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { file_names } = await req.json();
    if (!file_names || !Array.isArray(file_names)) {
      return Response.json({ error: 'file_names array required' }, { status: 400 });
    }

    // Şube kapsamı: admin ve MERKEZ tüm kayıtları, diğer kullanıcılar yalnızca kendi şubelerini görür
    const isAllBranches = user.role === 'admin' || (user.branch_name || user.data?.branch_name) === 'MERKEZ';
    const allowedBranches = [
      user.branch_id || user.data?.branch_id,
      ...(user.extra_branch_ids || user.data?.extra_branch_ids || [])
    ].filter(Boolean);
    const scopeQuery = isAllBranches ? {} : { branch_id: { $in: allowedBranches } };

    const allRecords = [];
    let skip = 0;
    const limit = 1000;
    let batch = [];

    do {
      batch = await base44.asServiceRole.entities.PolicyRecord.filter(scopeQuery, '-created_date', limit, skip);
      allRecords.push(...batch);
      skip += limit;
    } while (batch.length === limit);

    const results = file_names.map(fileName => {
      const record = allRecords.find(r => r.file_name === fileName);
      return {
        file_name: fileName,
        company: record?.company_name || '-',
        police_no: record?.extracted_data?.police_no || '-',
        template_number: record?.used_template_number || '-',
        status: record?.extraction_status || '-',
        created_date: record?.created_date || '-'
      };
    });

    return Response.json({
      success: true,
      count: results.length,
      records: results
    });
  } catch (error) {
    console.error('[GET-TEMPLATES] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});