import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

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

    const policyRecords = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);
    const companies = await base44.asServiceRole.entities.Company.list();
    const existingTypes = await base44.asServiceRole.entities.PolicyType.list('', 10000);

    const results = {
      created: [],
      skipped: [],
      errors: []
    };

    // Group by company and get unique policy names
    const policyByCompany = {};
    for (const record of policyRecords) {
      if (!record.company_id || !record.policy_type_name) continue;
      
      if (!policyByCompany[record.company_id]) {
        policyByCompany[record.company_id] = new Set();
      }
      policyByCompany[record.company_id].add(record.policy_type_name);
    }

    // Create missing PolicyType entries
    for (const [companyId, policyNames] of Object.entries(policyByCompany)) {
      const company = companies.find(c => c.id === companyId);
      if (!company) continue;

      for (const policyName of policyNames) {
        // Check if PolicyType already exists
        const exists = existingTypes.find(
          t => t.company_id === companyId && t.name === policyName
        );

        if (exists) {
          results.skipped.push({
            company: company.name,
            policy: policyName,
            reason: 'already_exists'
          });
        } else {
          try {
            const newType = await base44.asServiceRole.entities.PolicyType.create({
              name: policyName,
              company_id: companyId,
              company_name: company.name,
              extraction_fields: [
                { key: "police_no", label: "Poliçe No", type: "text", extraction_hint: "Poliçe numarası" },
                { key: "adi_soyadi", label: "Adı Soyadı", type: "text", extraction_hint: "Sigortalı adı" },
                { key: "baslangic_tarihi", label: "Başlangıç Tarihi", type: "date", extraction_hint: "Başlama tarihi (YYYY-MM-DD)" },
                { key: "brüt_prim", label: "Brüt Prim", type: "number", extraction_hint: "Prim tutarı" }
              ]
            });
            results.created.push({
              company: company.name,
              policy: policyName,
              id: newType.id
            });
          } catch (e) {
            results.errors.push({
              company: company.name,
              policy: policyName,
              error: e.message
            });
          }
        }
      }
    }

    return Response.json({
      summary: {
        total_unique_policies: Object.values(policyByCompany).reduce((sum, set) => sum + set.size, 0),
        created: results.created.length,
        skipped: results.skipped.length,
        errors: results.errors.length
      },
      results
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});