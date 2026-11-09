import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const withRateLimitRetry = async (operation, maxAttempts = 8) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const message = String(error?.message || '').toLowerCase();
      const isRateLimitError = error?.status === 429 || message.includes('rate limit') || message.includes('too many requests');
      if (!isRateLimitError || attempt === maxAttempts - 1) {
        throw error;
      }
      await wait(2000 * (attempt + 1) + Math.random() * 1000);
    }
  }
  throw lastError;
};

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

    // Tüm kayıtları batch halinde çek
    const allRecords = [];
    let skip = 0;
    const limit = 1000;
    let batch = [];

    do {
      batch = await withRateLimitRetry(() => base44.asServiceRole.entities.PolicyRecord.list('-created_date', limit, skip));
      allRecords.push(...batch);
      skip += limit;
      console.log(`[DISK-DUP-ADV] ${skip} kayıt çekildi...`);
    } while (batch.length === limit);

    console.log(`[DISK-DUP-ADV] Toplam ${allRecords.length} kayıt inceleniyor...`);

    // Grup anahtarı: company_id + police_no + used_template_number (Referans Poliçe No)
    const groupMap = new Map();

    for (const record of allRecords) {
      if (!record.company_id || !record.extracted_data?.police_no) {
        continue; // Eksik kriterler, skip
      }

      const policeNo = String(record.extracted_data.police_no).trim().toLocaleLowerCase('tr-TR');
      const referenceNo = String(record.used_template_number || 'no-ref').trim().toLocaleLowerCase('tr-TR');
      
      let zeyilNo = String(record.extracted_data.zeyil_no || '').trim().toLocaleLowerCase('tr-TR');
      if (!zeyilNo || zeyilNo === '0' || zeyilNo === '00' || zeyilNo === 'no-zeyil' || zeyilNo === 'null' || zeyilNo === 'undefined') {
        zeyilNo = '0';
      }

      // Normalize description by removing excess whitespace and standardizing turkish chars to avoid false splits
      let description = String(record.extracted_data.description || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr-TR');
      if (!description || description === 'no-desc' || description === 'null' || description === 'undefined') {
        description = 'no-desc';
      }

      // Grup anahtarı: şirket + poliçe no + zeyil no + açıklama
      const groupKey = `${record.company_id}_#_${policeNo}_#_${zeyilNo}_#_${description}`;

      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, []);
      }
      groupMap.get(groupKey).push(record);
    }

    // Duplicateları filtrele (2+ olan gruplar)
    const duplicateGroups = Array.from(groupMap.entries())
      .filter(([, records]) => records.length >= 2)
      .map(([key, records]) => {
        const [companyId, policeNo, zeyilNo, description] = key.split('_#_');
        return {
          company_id: companyId,
          police_no: policeNo,
          reference_no: records[0].used_template_number || null,
          zeyil_no: zeyilNo === 'no-zeyil' ? null : zeyilNo,
          description: description === 'no-desc' ? null : description,
          count: records.length,
          records: records.map(r => ({
            id: r.id,
            file_name: r.file_name,
            company_name: r.company_name,
            branch_name: r.branch_name,
            folder_path: r.folder_path,
            extraction_status: r.extraction_status,
            created_date: r.created_date,
            document_type: r.document_type,
            zeyil_type: r.zeyil_type,
            used_template_number: r.used_template_number,
            zeyil_no: r.extracted_data?.zeyil_no,
            description: r.extracted_data?.description
          }))
        };
      })
      .sort((a, b) => b.count - a.count);

    console.log(`[DISK-DUP-ADV] ${duplicateGroups.length} duplicate grup bulundu`);
    
    // İlk 30'unu log'la
    duplicateGroups.slice(0, 30).forEach((group, idx) => {
      console.log(`\n[DUP-${idx + 1}] Şirket: ${group.records[0].company_name}`);
      console.log(`    Poliçe No: ${group.police_no}, Referans No: ${group.reference_no || 'Yok'}`);
      console.log(`    ${group.count} kayıt:`);
      group.records.forEach((r, i) => {
        console.log(`      ${i + 1}. ${r.file_name} (${r.branch_name}, ${r.extraction_status})`);
      });
    });

    const totalDuplicateRecords = duplicateGroups.reduce((sum, g) => sum + g.count, 0);

    return Response.json({
      success: true,
      total_records: allRecords.length,
      duplicate_group_count: duplicateGroups.length,
      total_duplicate_records: totalDuplicateRecords,
      duplicates: duplicateGroups.slice(0, 100) // Frontend'de görüntülemek için ilk 100
    });
  } catch (error) {
    console.error('[DISK-DUP-ADV] Hata:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});