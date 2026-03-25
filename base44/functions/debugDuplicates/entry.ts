import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const companies = await base44.asServiceRole.entities.Company.list();
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list();

    const normalize = (s) => s.toLowerCase()
      .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
      .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
      .replace(/[^a-z0-9]/g, '');

    // Find duplicate companies
    const companyGroups = {};
    companies.forEach(c => {
      const norm = normalize(c.name);
      if (!companyGroups[norm]) companyGroups[norm] = [];
      companyGroups[norm].push(c);
    });

    const duplicates = Object.entries(companyGroups)
      .filter(([, items]) => items.length > 1)
      .map(([norm, items]) => ({
        normalized: norm,
        count: items.length,
        companies: items.map(c => ({ id: c.id, name: c.name }))
      }));

    // Count policy types per company
    const typesByCompany = {};
    policyTypes.forEach(pt => {
      if (!typesByCompany[pt.company_id]) typesByCompany[pt.company_id] = 0;
      typesByCompany[pt.company_id]++;
    });

    // Count records per company
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 2000);
    const recordsByCompany = {};
    records.forEach(r => {
      if (!recordsByCompany[r.company_id]) recordsByCompany[r.company_id] = 0;
      recordsByCompany[r.company_id]++;
    });

    // Detailed duplicate info
    const detailedDuplicates = duplicates.map(dup => ({
      ...dup,
      details: dup.companies.map(c => ({
        id: c.id,
        name: c.name,
        types: typesByCompany[c.id] || 0,
        records: recordsByCompany[c.id] || 0
      }))
    }));

    return Response.json({
      total_companies: companies.length,
      total_types: policyTypes.length,
      total_records: records.length,
      duplicate_groups: detailedDuplicates.length,
      duplicates: detailedDuplicates
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});