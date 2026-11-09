import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
  if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list('', 1000);
    const records = await base44.asServiceRole.entities.PolicyRecord.list('', 10000);

    const standardNames = {
      'Trafik Sigortası': 'Trafik',
      'Trafik': 'Trafik',
      'Kasko': 'Kasko',
      'Genişletilmiş Kasko': 'Kasko',
      'Dask': 'DASK',
      'DASK': 'DASK',
      'Zorunlu Deprem Sigortası': 'DASK',
      'Tamamlayıcı Sağlık Sigortası': 'Tamamlayıcı Sağlık',
      'Tamamlayıcı Sağlık': 'Tamamlayıcı Sağlık',
      'Sağlık': 'Sağlık',
      'Özel Sağlık': 'Sağlık',
      'Seyahat Sağlık': 'Seyahat Sağlık',
      'Seyahat Sağlık Sigortası': 'Seyahat Sağlık',
      'İhtiyari Mali Sorumluluk (İMM)': 'İhtiyari Mali Sorumluluk (İMM)',
      'İhtiyari Mali Sorumluluk': 'İhtiyari Mali Sorumluluk (İMM)',
      'İhtiyari Mali Mesuliyet Sigortası': 'İhtiyari Mali Sorumluluk (İMM)',
      'Konut': 'Konut',
      'Konut Paket': 'Konut',
      'İşyeri': 'İşyeri',
      'Nakliyat': 'Nakliyat',
      'Hayat': 'Hayat',
      'Ferdi Kaza': 'Ferdi Kaza',
      'Ferdi Kaza Sigorta Poliçesi': 'Ferdi Kaza'
    };

    const getStandardName = (name) => {
      if (!name) return 'Diğer';
      const exactMatch = standardNames[name];
      if (exactMatch) return exactMatch;
      
      const lower = name.toLowerCase();
      if (lower.includes('dask') || lower.includes('deprem')) return 'DASK';
      if (lower.includes('kasko')) return 'Kasko';
      if (lower.includes('tamamlayıcı')) return 'Tamamlayıcı Sağlık';
      if (lower.includes('seyahat')) return 'Seyahat Sağlık';
      if (lower.includes('ihtiyari') || lower.includes('imm') || lower.includes('mesuliyet')) return 'İhtiyari Mali Sorumluluk (İMM)';
      if (lower.includes('trafik')) return 'Trafik';
      if (lower.includes('sağlık')) return 'Sağlık';
      if (lower.includes('konut')) return 'Konut';
      if (lower.includes('işyeri')) return 'İşyeri';
      if (lower.includes('nakliyat')) return 'Nakliyat';
      if (lower.includes('hayat')) return 'Hayat';
      if (lower.includes('ferdi kaza')) return 'Ferdi Kaza';
      
      // Title case
      return name.charAt(0).toLocaleUpperCase('tr-TR') + name.slice(1).toLocaleLowerCase('tr-TR');
    };

    let updatedTypes = 0;
    for (const pt of policyTypes) {
      const newName = getStandardName(pt.name);
      if (pt.name !== newName) {
        await base44.asServiceRole.entities.PolicyType.update(pt.id, { name: newName });
        await new Promise(r => setTimeout(r, 100)); // Sleep to prevent rate limit
        updatedTypes++;
      }
    }

    let updatedRecords = 0;
    for (const r of records) {
      if (r.policy_type_name) {
        const newName = getStandardName(r.policy_type_name);
        if (r.policy_type_name !== newName) {
          await base44.asServiceRole.entities.PolicyRecord.update(r.id, { policy_type_name: newName });
          await new Promise(r => setTimeout(r, 100)); // Sleep to prevent rate limit
          updatedRecords++;
        }
      }
    }

    return Response.json({
      success: true,
      updatedTypes,
      updatedRecords
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});