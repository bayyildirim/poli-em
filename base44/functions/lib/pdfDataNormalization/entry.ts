// PDF veri normalizasyon utility'leri
import { fixTurkishEncoding, normalizeText } from './pdfEncodingFixes.js';

export const normalizeDate = (dateStr) => {
  if (!dateStr) return null;
  
  const raw = String(dateStr).trim();
  if (!raw || raw === 'NULL') return null;
  
  const datePatterns = [
    /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/,
    /(\d{4})[./-](\d{1,2})[./-](\d{1,2})/
  ];
  
  for (const pattern of datePatterns) {
    const match = raw.match(pattern);
    if (match) {
      let day, month, year;
      if (match[1].length === 4) {
        [year, month, day] = [match[1], match[2], match[3]];
      } else {
        [day, month, year] = [match[1], match[2], match[3]];
      }
      
      const isoDate = `${year}-${String(parseInt(month)).padStart(2, '0')}-${String(parseInt(day)).padStart(2, '0')}`;
      const date = new Date(isoDate);
      // Geçerli tarih VE gün/ay gerçekten eşleşiyorsa kabul et (örn. 32.03 -> Date "düzeltir", reddet)
      if (!isNaN(date.getTime()) &&
          date.getUTCDate() === parseInt(day) &&
          (date.getUTCMonth() + 1) === parseInt(month)) {
        return isoDate;
      }
      // Geçersiz tarih (örn. 32.03.2026): veriyi atma, PDF'deki ham değeri koru
      return raw;
    }
  }
  
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  
  return raw;
};

export const normalizeCurrency = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  
  const str = String(value).replace(/\s+/g, '').replace(/,/g, '.');
  const numeric = parseFloat(str);
  return isNaN(numeric) ? null : numeric;
};

export const normalizePoliceNo = (value) => {
  if (!value) return null;
  const str = String(value).replace(/\s+/g, '').replace(/-/g, '');
  return str || null;
};

export const normalizePlate = (value) => {
  if (!value) return null;
  const str = String(value).trim().toUpperCase();
  return str || null;
};

export const normalizeExtractedData = (rawData) => {
  if (!rawData || typeof rawData !== 'object') return {};
  
  const normalized = {};
  const dateKeys = new Set(['tanzim_tarihi', 'düzenleme_tarihi', 'duzenleme_tarihi', 
                            'baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 
                            'başlangic_tarihi', 'bitis_tarihi', 'bitiş_tarihi']);
  const currencyKeys = new Set(['prim', 'brüt_prim', 'brut_prim', 'prim_tutarı', 
                                'net_prim', 'tazminat', 'kur']);
  
  for (const [key, value] of Object.entries(rawData)) {
    if (value === null || value === undefined || value === 'NULL') {
      normalized[key] = null;
      continue;
    }
    
    // Encoding düzelt
    const fixedValue = typeof value === 'string' ? fixTurkishEncoding(value) : value;
    
    // Tarih normalizasyonu
    if (dateKeys.has(key)) {
      normalized[key] = normalizeDate(fixedValue);
    }
    // Para normalizasyonu
    else if (currencyKeys.has(key)) {
      normalized[key] = normalizeCurrency(fixedValue);
    }
    // Poliçe no
    else if (key === 'police_no' || key === 'yenileme_no' || key === 'zeyil_no') {
      normalized[key] = normalizePoliceNo(fixedValue);
    }
    // Plaka
    else if (key === 'plaka' || key === 'arac_plaka') {
      normalized[key] = normalizePlate(fixedValue);
    }
    // Diğer
    else {
      normalized[key] = typeof fixedValue === 'string' ? fixedValue.trim() : fixedValue;
    }
  }
  
  return normalized;
};