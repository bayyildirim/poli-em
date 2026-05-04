import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    
    let body = {};
    try {
        body = await req.json();
    } catch(e) {}
    
    const { template_id } = body;

    if (!template_id) {
      return Response.json({ error: 'Eksik parametre' }, { status: 400 });
    }

    const t = await base44.asServiceRole.entities.PolicyTemplate.filter({ id: template_id }, null, 1);
    const template = t[0];
    
    if (!template) {
      return Response.json({ error: 'Şablon bulunamadı' }, { status: 404 });
    }
    
    const actualOldNumber = template.template_number;

    const normalizePrefix = (name, isZeyil) => {
      if (!name) return isZeyil ? 'SBL-ZEYIL' : 'SBL';
      let str = String(name).toLocaleUpperCase('tr-TR');
      str = str.replace(/SİGORTA/g, '').replace(/ANONİM/g, '').replace(/ŞİRKETİ/g, '').replace(/A\.Ş\./g, '').replace(/ AŞ/g, '').trim();
      str = str.replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
      const firstWord = str.split(' ')[0].replace(/[^A-Z0-9]/g, '');
      const basePrefix = firstWord.substring(0, 10) || 'SBL';
      return isZeyil ? `${basePrefix}-ZEYIL` : basePrefix;
    };

    const docType = template.document_type || (String(template.extracted_data?.police_zeyil_adi || '').toLocaleLowerCase('tr-TR') === 'poliçe' ? 'Poliçe' : 'Zeyil');
    const isZeyil = docType === 'Zeyil';
    const prefix = normalizePrefix(template.company_name, isZeyil);

    const existingTemplates = await base44.asServiceRole.entities.PolicyTemplate.filter({ company_id: template.company_id });
    
    const existingNumbers = existingTemplates
      .map(temp => temp.template_number)
      .filter(n => n && new RegExp(`^${prefix}-\\d+$`).test(n))
      .map(n => parseInt(n.replace(`${prefix}-`, ''), 10));
      
    const maxNum = existingNumbers.length > 0 ? Math.max(...existingNumbers) : 0;
    const newNumber = `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;

    if (actualOldNumber === newNumber) {
        return Response.json({ success: true, message: 'Şablon numarası mevcut verilerle zaten uyumlu.', new_number: actualOldNumber, updated_records: 0 });
    }

    await base44.asServiceRole.entities.PolicyTemplate.update(template.id, { template_number: newNumber });

    let updatedRecords = 0;
    if (actualOldNumber) {
        let skip = 0;
        while (true) {
          const batch = await base44.asServiceRole.entities.PolicyRecord.filter({ used_template_number: actualOldNumber }, null, 1000, skip);
          if (batch.length === 0) break;
          
          const promises = [];
          for (const record of batch) {
            promises.push(base44.asServiceRole.entities.PolicyRecord.update(record.id, { used_template_number: newNumber }));
            updatedRecords++;
          }
          await Promise.all(promises);
          skip += 1000;
        }
    }

    return Response.json({ success: true, updated_records: updatedRecords, new_number: newNumber });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});