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

    const companies = await base44.asServiceRole.entities.Company.list();
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
    const policyRecords = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);

    // Normalize function: remove special chars, lowercase, trim
    const normalize = (str) => {
      if (!str) return '';
      let result = String(str).toLowerCase();
      // Turkish char normalization
      result = result.replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c');
      // Split into words, filter out common ones, rejoin
      const words = result.split(/[^a-z0-9]+/).filter(w => {
        const ignore = ['a', 's', 'as', 'anonim', 'turk', 'sirketi', 'sirket', 'sigorta', 'hayat', 'inc', 'ltd'];
        return w && !ignore.includes(w);
      });
      return words.join('').trim();
    };

    // Manual duplicate mapping (based on visual inspection)
    const duplicateMap = {
      'ankara': ['ANKARA ANONİM TÜRK SİGORTA ŞİRKETİ', 'ANKARA SİGORTA'],
    };

    const duplicates = [];
    for (const [key, names] of Object.entries(duplicateMap)) {
      const group = companies.filter(c => names.includes(c.name));
      if (group.length > 1) {
        duplicates.push({
          normalized_key: key,
          companies: group.map(c => ({
            id: c.id,
            name: c.name,
            types: policyTypes.filter(pt => pt.company_id === c.id).length,
            records: policyRecords.filter(r => r.company_id === c.id).length,
          })),
        });
      }
    }

    return Response.json({
      total_companies: companies.length,
      duplicate_groups: duplicates.length,
      duplicates: duplicates,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});