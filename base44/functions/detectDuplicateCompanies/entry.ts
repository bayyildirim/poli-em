import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companies = await base44.asServiceRole.entities.Company.list();
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
    const policyRecords = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);

    // Normalize function: remove special chars, lowercase, trim
    const normalize = (str) => {
      if (!str) return '';
      return String(str)
        .toLowerCase()
        .replace(/a\.ş\.?/g, '')
        .replace(/inc\.?/g, '')
        .replace(/ltd\.?/g, '')
        .replace(/ş/g, 's')
        .replace(/ğ/g, 'g')
        .replace(/ü/g, 'u')
        .replace(/ö/g, 'o')
        .replace(/ı/g, 'i')
        .replace(/ç/g, 'c')
        .replace(/[^a-z0-9]/g, '')
        .trim();
    };

    // Group by normalized name
    const groups = {};
    companies.forEach(c => {
      const key = normalize(c.name);
      if (!groups[key]) groups[key] = [];
      groups[key].push(c);
    });

    // Find duplicates (groups with more than 1 entry)
    const duplicates = [];
    Object.entries(groups).forEach(([key, companyGroup]) => {
      if (companyGroup.length > 1) {
        const typeCount = companyGroup.map(c => ({
          id: c.id,
          name: c.name,
          types: policyTypes.filter(pt => pt.company_id === c.id).length,
          records: policyRecords.filter(r => r.company_id === c.id).length,
        }));
        
        duplicates.push({
          normalized_key: key,
          companies: typeCount,
        });
      }
    });

    return Response.json({
      total_companies: companies.length,
      duplicate_groups: duplicates.length,
      duplicates: duplicates,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});