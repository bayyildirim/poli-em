// PDF encoding ve normalizasyon utility'leri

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

export const fixTurkishEncodingDeep = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const result = Array.isArray(obj) ? [...obj] : { ...obj };
  for (const key of Object.keys(result)) {
    if (typeof result[key] === 'string') {
      result[key] = fixTurkishEncoding(result[key]);
    } else if (Array.isArray(result[key])) {
      result[key] = result[key].map(item => typeof item === 'string' ? fixTurkishEncoding(item) : item);
    } else if (typeof result[key] === 'object' && result[key] !== null) {
      result[key] = fixTurkishEncodingDeep(result[key]);
    }
  }
  return result;
};

export const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

export const isDefinitelyPolice = (normalizedValue) => {
  if (!normalizedValue) return false;
  if (['police', 'policee', 'policepolice', 'policepoliçe', 'poliçe', 'policebelgesi', 'anapolice', 'yenileme', 'yenilepeliçe'].includes(normalizedValue)) return true;
  if (normalizedValue.includes('anapolice') || normalizedValue.includes('yenileme')) return true;
  if (normalizedValue.includes('police') && !normalizedValue.includes('zeyil') && !normalizedValue.includes('iptal') && !normalizedValue.includes('degis') && !normalizedValue.includes('tecdit') && !normalizedValue.includes('iade') && !normalizedValue.includes('tahakkuk') && !normalizedValue.includes('satis') && !normalizedValue.includes('ekbelge')) {
    return true;
  }
  return false;
};

export const hasMeaningfulValue = (value, key = null) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return false;
    if (key === 'zeyil_no') {
      const normalized = trimmed.replace(/[\s\-–—_.\/\\]+/g, '');
      if (normalized.length === 0) return false;
      return true;
    }
    return true;
  }
  return true;
};

export const normalizePoliceNo = (value) => {
  if (!value) return value;
  const str = String(value).trim().replace(/[\s\-–—]+/g, '');
  return /^\d+$/.test(cleaned) ? cleaned : str;
};

export const normalizePlaka = (value) => {
  if (!value) return value;
  const raw = String(value).trim().toLocaleUpperCase('tr-TR').replace(/[\s\-–—]+/g, '');
  if (!raw) return value;
  const match = raw.match(/^(\d{1,2})([A-ZÇĞİÖŞÜ]{1,4})(\d{1,4})$/);
  if (match) return `${match[1]} ${match[2]} ${match[3]}`;
  return String(value).trim().toLocaleUpperCase('tr-TR');
};

export const normalizeSigortaliAdi = (value) => {
  if (!value) return value;
  const str = String(value).trim().replace(/\s+/g, ' ').trim();
  return str.toLocaleUpperCase('tr-TR');
};