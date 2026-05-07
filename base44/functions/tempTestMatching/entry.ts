import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  
  const serverStr = "320-25-04N-TUROTO TURGAY GÖÇER ALLİANZ İŞYERİ YENİLEME.PDF";
  const diskStr = "320-25-04N-TUROTO TURGAY GÖÇER ALLİANZ İŞYERİ YENİLEME.pdf";
  
  const serverNorm = serverStr.trim().toLowerCase();
  const diskNorm = diskStr.trim().toLowerCase();
  
  // also try toLocaleLowerCase
  const serverNormTr = serverStr.trim().toLocaleLowerCase('tr-TR');
  const diskNormTr = diskStr.trim().toLocaleLowerCase('tr-TR');

  return Response.json({
    serverStr,
    diskStr,
    serverNorm,
    diskNorm,
    match_lower: serverNorm === diskNorm,
    match_locale_lower: serverNormTr === diskNormTr,
    diff: serverNorm.split('').map((c, i) => [c, diskNorm[i], c === diskNorm[i]])
  });
});