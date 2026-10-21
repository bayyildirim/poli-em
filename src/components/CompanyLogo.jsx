import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';

const COMPANY_LOGOS = {
  'AKSIGORTA': 'aksigorta.com.tr',
  'ALLIANZ': 'allianz.com.tr',
  'ANADOLU': 'anadolusigorta.com.tr',
  'ANKARA': 'ankarasigorta.com.tr',
  'AXA': 'axasigorta.com.tr',
  'CORPUS': 'corpussigorta.com.tr',
  'DOGA': 'dogasigorta.com',
  'HDI': 'hdisigorta.com.tr',
  'HEPIYI': 'hepiyi.com.tr',
  'KORU': 'korusigorta.com.tr',
  'MAGDEBURGER': 'magdeburger.com.tr',
  'MAPFRE': 'mapfre.com.tr',
  'SOMPO': 'somposigorta.com.tr',
  'TURKIYE': 'https://media.base44.com/images/public/69c2ce2cf8e636f77b0b3d3d/b5cee7e4b_image.png',
  'NEOVA': 'neova.com.tr',
  'RAY': 'https://www.raysigorta.com.tr/assets/img/logo.svg',
  'ZURICH': 'https://media.base44.com/images/public/69c2ce2cf8e636f77b0b3d3d/c245a6771_image.png',
  'QUICK': 'quicksigorta.com',
  'ETHICA': 'ethicasigorta.com.tr',
  'GROUPAMA': 'groupama.com.tr',
  'BEREKET': 'bereketsigorta.com.tr',
  'GULF': 'gulfsigorta.com.tr',
  'ORIENT': 'orientsigorta.com.tr',
  'TURK NIPPON': 'turknippon.com',
  'EUREKO': 'eurekosigorta.com.tr',
  'GENERALI': 'generali.com.tr',
  'ACIBADEM': 'bupasigorta.com.tr',
  'BUPA': 'bupasigorta.com.tr',
  'SEKER': 'sekersigorta.com.tr',
  'UNICO': 'unicosigorta.com.tr',
  'AREX': 'arexsigorta.com.tr',
  'AVEA': 'aveasigorta.com.tr',
  'DOGAS': 'dogasigorta.com',
  'DEMIR': 'demirsigorta.com.tr',
  'ARKAS': 'arkassigorta.com.tr',
  'REFERANS': 'referanssigorta.net'
};

const normalizeStr = (str) => {
  return str.toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I')
    .replace(/I/g, 'I')
    .replace(/Ö/g, 'O')
    .replace(/Ü/g, 'U')
    .replace(/Ş/g, 'S')
    .replace(/Ç/g, 'C')
    .replace(/Ğ/g, 'G')
    .replace(' SİGORTA', '')
    .replace(' SIGORTA', '')
    .replace(' A.Ş.', '')
    .replace(' A.S.', '')
    .trim();
};

export const getCompanyLogoInfo = (name) => {
  if (!name) return null;
  const normalizedName = normalizeStr(name);
  
  for (const [key, value] of Object.entries(COMPANY_LOGOS)) {
    if (normalizedName.includes(key)) {
      return value;
    }
  }
  return null;
};

// Site adresi girilmişse (örn. https://www.anasigorta.com.tr/site/) görsel uzantısı
// olmadığı için doğrudan gösterilemez; alan adından logo adresi üretilir.
export const resolveLogoUrl = (raw) => {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (/\.(png|jpe?g|svg|webp|gif|ico)(\?.*)?$/i.test(value)) return value;
  let host = '';
  try {
    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    host = new URL(withProtocol).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  if (!host.includes('.')) return null;
  return `https://logo.clearbit.com/${host}`;
};

const faviconUrl = (target) => target.includes('logo.clearbit.com')
  ? `https://www.google.com/s2/favicons?domain=${target.split('/').pop()}&sz=128`
  : `https://www.google.com/s2/favicons?domain=${String(target).replace(/^https?:\/\//, '').split('/')[0]}&sz=128`;

export default function CompanyLogo({ name, url, className = 'w-full h-full' }) {
  const [errorLevel, setErrorLevel] = useState(0);

  const candidates = [];
  const explicit = resolveLogoUrl(url);
  if (explicit) {
    candidates.push(explicit);
    candidates.push(faviconUrl(explicit));
  }
  const info = getCompanyLogoInfo(name);
  if (info) {
    if (info.startsWith('http')) {
      candidates.push(info);
    } else {
      candidates.push(`https://logo.clearbit.com/${info}`);
      candidates.push(`https://www.google.com/s2/favicons?domain=${info}&sz=128`);
    }
  }

  useEffect(() => { setErrorLevel(0); }, [url, name]);

  const src = candidates[errorLevel];
  if (!src) return <Building2 className={`${className} text-primary`} />;

  return (
    <img
      src={src}
      alt={name}
      className={`${className} object-contain p-0.5 rounded-lg`}
      onError={() => setErrorLevel(prev => prev + 1)}
    />
  );
}