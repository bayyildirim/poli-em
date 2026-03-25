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
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 2000);

    const normalize = (s) => s.toLowerCase()
      .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
      .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
      .replace(/[^a-z0-9]/g, '');

    // Group by normalized name
    const companyGroups = {};
    companies.forEach(c => {
      const norm = normalize(c.name);
      if (!companyGroups[norm]) companyGroups[norm] = [];
      companyGroups[norm].push(c);
    });

    const results = { merged: 0, records_updated: 0, types_updated: 0, deleted: 0 };

    // For each duplicate group
    for (const [norm, items] of Object.entries(companyGroups)) {
      if (items.length <= 1) continue;

      // Keep the one with most records+types, delete others
      const sorted = items.sort((a, b) => {
        const aCount = (records.filter(r => r.company_id === a.id).length) + (policyTypes.filter(pt => pt.company_id === a.id).length);
        const bCount = (records.filter(r => r.company_id === b.id).length) + (policyTypes.filter(pt => pt.company_id === b.id).length);
        return bCount - aCount;
      });

      const keepCompany = sorted[0];
      const duplicates = sorted.slice(1);

      for (const dupCompany of duplicates) {
        // Move records
        const dupRecords = records.filter(r => r.company_id === dupCompany.id);
        for (const r of dupRecords) {
          await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
            company_id: keepCompany.id,
            company_name: keepCompany.name
          });
          results.records_updated++;
        }

        // Move types
        const dupTypes = policyTypes.filter(pt => pt.company_id === dupCompany.id);
        for (const pt of dupTypes) {
          await base44.asServiceRole.entities.PolicyType.update(pt.id, {
            company_id: keepCompany.id,
            company_name: keepCompany.name
          });
          results.types_updated++;
        }

        // Delete duplicate
        await base44.asServiceRole.entities.Company.delete(dupCompany.id);
        results.deleted++;
        results.merged++;
      }
    }

    return Response.json({ success: true, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});