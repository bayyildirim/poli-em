import { getPrimTRY, getRecordDateObj } from '@/lib/utils';

// Sağlık poliçesinin teminat tipini belirler:
// 'yatarak_ayakta' (hem yatarak hem ayakta) | 'yatarak' (sadece yatarak) | null (belirsiz)
// Birincil kural: PDF'den çıkarılan "Yatışsız Tedavi" (ayakta) yıllık hak sayısı.
//   hak sayısı > 0  → ayakta teminatı da var → 'yatarak_ayakta'
//   hak sayısı = 0  → sadece yatarak → 'yatarak'
// Hak sayısı verisi yoksa eski açıklama metni mantığına düşer.
export function getCoverageType(record) {
  const d = record.extracted_data || {};

  // Birincil: ayakta hak sayısı alanı
  const hak = d.ayakta_hak_sayisi;
  if (hak !== undefined && hak !== null && hak !== '') {
    return Number(hak) > 0 ? 'yatarak_ayakta' : 'yatarak';
  }

  // Yedek: açıklama metninde yatarak/ayakta kelimesi
  const text = [d.description, d.police_zeyil_adi, record.policy_type_name]
    .filter(Boolean).join(' ').toLocaleLowerCase('tr-TR');
  const hasYatarak = text.includes('yatarak');
  const hasAyakta = text.includes('ayakta');
  if (!hasYatarak && !hasAyakta) return null;
  if (hasYatarak && hasAyakta) return 'yatarak_ayakta';
  if (hasYatarak) return 'yatarak';
  return null;
}

// Bir kaydın belirli bir hedefin kapsamına girip girmediğini kontrol eder
// (şube + opsiyonel şirket + opsiyonel ana tür + opsiyonel teminat tipi + tarih aralığı).
function recordMatchesTarget(record, target, startDate, endDate) {
  if (record.extraction_status !== 'completed') return false;
  if (record.branch_id !== target.branch_id) return false;

  // Şirket filtresi
  if (target.company_id && record.company_id !== target.company_id) return false;

  // Ana tür / ürün filtresi: poliçe türü adı (TRAFİK, KASKO...) ile tam eşleşme
  if (target.main_category) {
    const recCat = String(record.policy_type_name || '').trim().toLocaleLowerCase('tr-TR');
    const wanted = String(target.main_category).trim().toLocaleLowerCase('tr-TR');
    if (recCat !== wanted) return false;
  }

  // Ürün kodu filtresi: poliçe açıklamasında (description) kod geçiyor mu
  if (target.product_code) {
    const desc = String(record.extracted_data?.description || '').toLocaleLowerCase('tr-TR');
    const code = String(target.product_code).trim().toLocaleLowerCase('tr-TR');
    if (!desc.includes(code)) return false;
  }

  // Teminat tipi filtresi (sağlık): yatarak / yatarak+ayakta
  if (target.coverage_type) {
    if (getCoverageType(record) !== target.coverage_type) return false;
  }

  // Tarih aralığı
  const d = getRecordDateObj(record);
  if (!d) return false;
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;

  return true;
}

// Bir hedefin gerçekleşmesini hesaplar: { actualCount, actualPremium, countPct, premiumPct }
export function calcTargetProgress(target, records) {
  const startDate = target.start_date ? new Date(target.start_date + 'T00:00:00') : null;
  const endDate = target.end_date ? new Date(target.end_date + 'T23:59:59') : null;

  let actualCount = 0;
  let actualPremium = 0;

  for (const r of records) {
    if (!recordMatchesTarget(r, target, startDate, endDate)) continue;
    actualCount += 1;
    actualPremium += getPrimTRY(r);
  }

  const countPct = target.target_count > 0 ? (actualCount / target.target_count) * 100 : null;
  const premiumPct = target.target_premium > 0 ? (actualPremium / target.target_premium) * 100 : null;

  // Genel ilerleme: tanımlı olan ölçütlerin ortalaması
  const pcts = [countPct, premiumPct].filter(p => p !== null);
  const overallPct = pcts.length > 0 ? pcts.reduce((s, p) => s + p, 0) / pcts.length : 0;
  // Tüm tanımlı ölçütler %100'e ulaştı mı (tamamlandı sayılması için hepsi dolmalı)
  const allComplete = pcts.length > 0 && pcts.every(p => p >= 100);

  return { actualCount, actualPremium, countPct, premiumPct, overallPct, allComplete };
}

// Hedef durum etiketi
// allComplete: tanımlı tüm ölçütler (adet ve/veya prim) %100'e ulaştıysa true.
// Yalnızca hepsi tamamlandığında "Tamamlandı" (yeşil) olur; yarım kalanlar yeşil olmaz.
export function getTargetStatus(overallPct, endDate, allComplete = overallPct >= 100) {
  const now = new Date();
  const expired = endDate && new Date(endDate + 'T23:59:59') < now;

  if (allComplete) return { label: 'Tamamlandı', color: 'emerald' };
  if (expired) return { label: 'Süresi Doldu', color: 'red' };
  if (overallPct >= 75) return { label: 'İyi Gidiyor', color: 'blue' };
  if (overallPct >= 40) return { label: 'Devam Ediyor', color: 'amber' };
  return { label: 'Başlangıç', color: 'slate' };
}

// Hızlı tarih aralığı seçenekleri (YYYY-MM-DD döner)
export function getQuickRange(key) {
  const now = new Date();
  const fmt = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  switch (key) {
    case 'today':
      return { start: fmt(now), end: fmt(now) };
    case 'thisWeek': {
      const day = now.getDay() === 0 ? 6 : now.getDay() - 1; // Pazartesi başlangıç
      const start = new Date(now); start.setDate(now.getDate() - day);
      const end = new Date(start); end.setDate(start.getDate() + 6);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'thisMonth': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'thisQuarter': {
      const q = Math.floor(now.getMonth() / 3);
      const start = new Date(now.getFullYear(), q * 3, 1);
      const end = new Date(now.getFullYear(), q * 3 + 3, 0);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'thisYear': {
      const start = new Date(now.getFullYear(), 0, 1);
      const end = new Date(now.getFullYear(), 11, 31);
      return { start: fmt(start), end: fmt(end) };
    }
    default:
      return null;
  }
}

export const QUICK_RANGES = [
  { key: 'today', label: 'Bugün' },
  { key: 'thisWeek', label: 'Bu Hafta' },
  { key: 'thisMonth', label: 'Bu Ay' },
  { key: 'thisQuarter', label: 'Bu Çeyrek' },
  { key: 'thisYear', label: 'Bu Yıl' },
];

export const formatPrimTRY = (val) =>
  new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(val || 0) + ' ₺';