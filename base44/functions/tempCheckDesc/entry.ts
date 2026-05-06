import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000);
  
  let fixedCount = 0;
  
  for (const r of records) {
    let needsUpdate = false;
    const newData = { ...r.extracted_data };
    
    if (newData.description && (newData.description.includes('\u0007') || newData.description.includes('\x07'))) {
      newData.description = newData.description.replace(/\u0007/g, 'Ç').replace(/\x07/g, 'Ç');
      needsUpdate = true;
    }
    
    if (newData.police_zeyil_adi && (newData.police_zeyil_adi.includes('\u0007') || newData.police_zeyil_adi.includes('\x07'))) {
      newData.police_zeyil_adi = newData.police_zeyil_adi.replace(/\u0007/g, 'Ç').replace(/\x07/g, 'Ç');
      needsUpdate = true;
    }
    
    if (needsUpdate) {
      await base44.asServiceRole.entities.PolicyRecord.update(r.id, {
        extracted_data: newData
      });
      fixedCount++;
    }
  }

  return Response.json({
    fixedCount
  });
});