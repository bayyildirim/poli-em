import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  const fileNames = [
    "320-25-04N-TUROTO TURGAY GÖÇER ALLİANZ İŞYERİ YENİLEME.pdf",
    "061-GELİBOLU TUZLA DENİZCİLİK 17 EL 676 NEOVA TRF.pdf",
    "011Y-EMRE ÜNAL 17 UF574 HEPİYİ TRF.pdf",
    "177A-KOCABIYIK TSS MEBD. İPTAL.pdf",
    "176-KARAOĞLU AİLESİ ALLIANZ TSS.pdf",
    "011-RABİA PARLAR GÜLTEPE KASKO DOĞA.pdf"
  ];
  
  const results = {};
  
  for (const fileName of fileNames) {
    // Normalization logic similar to watcher/getExistingFileNames
    const normalizedName = fileName.normalize('NFC').trim();
    const records = await base44.asServiceRole.entities.PolicyRecord.filter({
      file_name: normalizedName
    });
    
    // Also try case-insensitive/variant search
    if (records.length === 0) {
      const allRecords = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 5000);
      const match = allRecords.find(r => r.file_name && r.file_name.toLowerCase('tr-TR') === normalizedName.toLowerCase('tr-TR'));
      results[fileName] = match ? [match] : [];
    } else {
      results[fileName] = records;
    }
  }

  return Response.json(results);
});