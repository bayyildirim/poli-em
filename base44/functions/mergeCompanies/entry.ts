import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// Birleştirme haritası: kötü ID -> iyi ID
// SOMPO SIGORTA (69c3383f) -> SOMPO SİGORTA A.Ş. (69c33829)
// DOĞA SIGORTA (69c33822) -> DOĞA SİGORTA A.Ş. (69c33882)
// ANKARA SIGORTA (69c33826) -> ANKARA ANONİM TÜRK SİGORTA ŞİRKETİ (69c33866)
// HEPIYI SIGORTA (69c33863) -> HEPİYİ SİGORTA (69c32620)
// KORU SIGORTA (69c33849) -> KORU SİGORTA (69c3261c)
// ŞEKER SIGORTA (69c33864) -> ŞEKER SİGORTA (name fix, keep same)
// HDI SIGORTA (69c33843) -> HDI SİGORTA (name fix, keep same)
// REFERANS SIGORTA -> REFERANS SİGORTA (name fix)
// NEOVA SIGORTA -> NEOVA SİGORTA (name fix)
// QUICK SIGORTA -> QUICK SİGORTA (name fix)
// CORPUS SIGORTA -> CORPUS SİGORTA (name fix)

const MERGES = [
  // [bad_id, keep_id, keep_name]
  ['69c3383fcd98304aecb57295', '69c338299fdd2adabb979823', 'SOMPO SİGORTA A.Ş.'],   // SOMPO SIGORTA -> SOMPO SİGORTA A.Ş.
  ['69c338227b0be0555d6b4ceb', '69c33882a2499c368042d6bb', 'DOĞA SİGORTA A.Ş.'],    // DOĞA SIGORTA -> DOĞA SİGORTA A.Ş.
  ['69c338263c8e61ef5acf96ee', '69c33866fa703d082dd25928', 'ANKARA ANONİM TÜRK SİGORTA ŞİRKETİ'], // ANKARA SIGORTA
  ['69c338631eda290b730ce33a', '69c32620e02200b5aa5d6e39', 'HEPİYİ SİGORTA'],       // HEPIYI SIGORTA -> HEPİYİ SİGORTA
  ['69c33849d9d1ac9c9a115051', '69c3261c242c36ec0ccaf286', 'KORU SİGORTA'],          // KORU SIGORTA -> KORU SİGORTA
];

// Sadece isim düzeltmesi gereken şirketler (tekrar yok, sadece Türkçe karakter düzeltmesi)
const NAME_FIXES = [
  ['69c33864ae1ba20bb854313d', 'ŞEKER SİGORTA'],
  ['69c3384387c9b26a27afd13d', 'HDI SİGORTA'],
  ['69c338601dfc71eddfd50211', 'REFERANS SİGORTA'],
  ['69c33836d0a876d3299e5f9d', 'NEOVA SİGORTA'],
  ['69c3382ed991ffbd78198ff3', 'QUICK SİGORTA'],
  ['69c33820d2556b270e744399', 'CORPUS SİGORTA'],
];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const results = { merged: 0, records_updated: 0, policy_types_updated: 0, name_fixes: 0, deleted: 0 };

    // 1. PolicyRecord ve PolicyType'ları al
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 2000);
    const allPolicyTypes = await base44.asServiceRole.entities.PolicyType.list();

    // 2. Birleştirme işlemleri
    for (const [badId, keepId, keepName] of MERGES) {
      // PolicyRecord'larda şirket ID'sini güncelle
      const badRecords = allRecords.filter(r => r.company_id === badId);
      const keepCompany = (await base44.asServiceRole.entities.Company.list()).find(c => c.id === keepId);
      if (!keepCompany) continue;

      for (const r of badRecords) {
        await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
          company_id: keepId,
          company_name: keepName
        });
        results.records_updated++;
      }

      // PolicyType'larda şirket ID'sini güncelle
      const badTypes = allPolicyTypes.filter(pt => pt.company_id === badId);
      for (const pt of badTypes) {
        await base44.asServiceRole.entities.PolicyType.update(pt.id, {
          company_id: keepId,
          company_name: keepName
        });
        results.policy_types_updated++;
      }

      // Eski şirketi sil
      await base44.asServiceRole.entities.Company.delete(badId);
      results.deleted++;
      results.merged++;
    }

    // 3. İsim düzeltmeleri
    for (const [id, newName] of NAME_FIXES) {
      await base44.asServiceRole.entities.Company.update(id, { name: newName });
      results.name_fixes++;
    }

    return Response.json({ success: true, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});