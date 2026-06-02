// PDF encoding bozukluklarını düzeltme utility'leri

export const fixTurkishEncoding = (value) => {
  if (!value || typeof value !== 'string') return value;
  const r = value;
  const reps = [
    [/Åž/g,'Ş'],[/Å\u009f/g,'ş'],[/Äž/g,'Ğ'],[/ÄŸ/g,'ğ'],
    [/Ãœ/g,'Ü'],[/Ã¼/g,'ü'],[/Ã–/g,'Ö'],[/Ã¶/g,'ö'],
    [/Ä°/g,'İ'],[/Ä±/g,'ı'],[/Ã‡/g,'Ç'],[/Ã§/g,'ç'],
    [/\x07/g,'Ç'],[/GENIÖLETİLMİÖ/g,'GENİŞLETİLMİŞ'],
    [/GEN[Iİ]ÖLET[Iİ]LM[Iİ]Ö/gi,'GENİŞLETİLMİŞ'],
    [/ARA\s+LAR/g,'ARAÇLAR'],[/ARA\|LAR/g,'ARAÇLAR'],
    [/ARA\u0000LAR/g,'ARAÇLAR'],[/POLİ\s+ESİ/g,'POLİÇESİ'],
    [/POLİ\|ESİ/g,'POLİÇESİ'],[/POLİ\u0000ESİ/g,'POLİÇESİ'],
    [/POLI\s+ESI/g,'POLİÇESİ'],[/ARA\s+LARI/g,'ARAÇLARI'],
    [/Y[İiIı]E[iIı]T/g,'YİĞİT'],[/deei[ŘřŔŕR]ikliei/g,'değişikliği'],
    [/Poli\s+ede/g,'Poliçede'],[/poli\s+ede/g,'poliçede'],
    [/y\s+r\s+rl\s+k/g,'yürürlük'],[/g\s+ncellenmi/g,'güncellenmi'],
    [/belirtilmemi[ŘřŔŕR]tir/g,'belirtilmemiştir'],
    [/AV[ŘřŔŕR]AR/g,'AVŞAR'],[/[ŘŔ]/g,'Ş'],[/[řŕ]/g,'ş']
  ];
  for (const [p, t] of reps) r = r.replace(p, t);
  return r;
};

export const normalizeText = (value = '') => {
  if (!value) return '';
  return String(value).trim().toLowerCase()
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
};

export const isDefinitivePolice = (extractedData) => {
  const policeZeyil = String(extractedData?.police_zeyil_adi || '').trim().toLocaleLowerCase('tr-TR');
  const hasYenilemeNo = extractedData?.yenileme_no !== undefined && extractedData?.yenileme_no !== null;
  const isYenileme = policeZeyil.includes('yenileme') || policeZeyil.includes('tecdit') || 
                     policeZeyil.includes('ana poliçe') || policeZeyil.includes('ana poliçe');
  return (hasYenilemeNo && parseInt(String(extractedData.yenileme_no)) >= 1) || isYenileme;
};

export const validateInsuranceData = (extractedData) => {
  const hasMeaningfulData = Object.keys(extractedData).some(key => {
    const value = extractedData[key];
    return value !== null && value !== undefined && value !== '' && value !== 'NULL';
  });
  return hasMeaningfulData;
};