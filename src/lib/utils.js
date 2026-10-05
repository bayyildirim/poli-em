import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs))
} 


export const isIframe = window.self !== window.top;

export function parseRecordDate(dateStr) {
  if (!dateStr) return null;
  const str = String(dateStr).trim();
  
  // DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const match = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (match) {
    const day = parseInt(match[1]);
    const month = parseInt(match[2]) - 1;
    const year = parseInt(match[3]);
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }
  
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

export function parseTurkishNumber(val) {
  if (typeof val === 'number') return val;
  if (val === null || val === undefined || val === '') return 0;
  const str = String(val).trim();
  
  if (/^[0-9]+(\.[0-9]+)?$/.test(str)) return parseFloat(str);
  
  if (str.includes('.') && str.includes(',')) {
     if (str.indexOf('.') < str.indexOf(',')) {
        return parseFloat(str.replace(/\./g, '').replace(/,/g, '.'));
     } else {
        return parseFloat(str.replace(/,/g, ''));
     }
  }
  if (str.includes(',') && !str.includes('.')) {
     return parseFloat(str.replace(/,/g, '.'));
  }
  if (str.includes('.') && !str.includes(',')) {
     const parts = str.split('.');
     if (parts[parts.length - 1].length === 2) {
       return parseFloat(str);
     } else {
       return parseFloat(str.replace(/\./g, ''));
     }
  }
  
  return parseFloat(str) || 0;
}

export function getPrimTRY(r) {
  const data = r.extracted_data || {};
  const rawPrim = data['brüt_prim'] ?? data['prim'] ?? data['prim_tutarı'] ?? 0;
  const prim = parseTurkishNumber(rawPrim);
  
  let kur = 1;
  const rawKur = data['kur'];
  const hasKur = rawKur !== undefined && rawKur !== null && rawKur !== '';
  if (hasKur) {
     const parsedKur = parseTurkishNumber(rawKur);
     if (parsedKur > 0) kur = parsedKur;
  }
  
  // Tarihsel veya poliçede yazılı kur yoksa güncel/varsayılan kurla TL tutarı uydurma.
  const currency = String(data.para_birimi || '').trim().toUpperCase();
  if (['EUR', 'USD', 'GBP'].includes(currency) &&
      (!hasKur || (!(parseTurkishNumber(rawKur) > 1) && !(data._manual_fields || []).includes('kur')) || data.kur_source === 'live')) return 0;

  const result = prim * kur;
  const zeyilStatus = String(data['police_zeyil_adi'] || '').toLocaleLowerCase('tr-TR');
  const zeyilType = String(data['zeyil_konusu'] || data['zeyil_tipi'] || r.zeyil_type || '').toLocaleLowerCase('tr-TR');
  
  if (zeyilStatus.includes('iptal') || zeyilType.includes('iptal')) {
    return -Math.abs(result);
  }
  return result;
}

export function getRecordDateObj(r) {
  const data = r.extracted_data || {};
  const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
  if (dateStr) {
    const parsed = parseRecordDate(dateStr);
    if (parsed) return parsed;
  }
  return r.created_date ? new Date(r.created_date) : null;
}