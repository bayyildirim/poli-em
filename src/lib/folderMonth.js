const MONTHS_TR = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

// Klasör yolundan yalnızca ay bilgisini çıkarır
// (örn: "G:\...\2026\12-MERKEZ ARALIK" -> "ARALIK", POLİTASİS kayıtlarında dosya adından türetir)
export function folderMonth(folderPath, fileName) {
  const segs = String(folderPath || '').split(/[/\\]/).filter(Boolean);
  const last = segs[segs.length - 1] || '';
  const upper = last.toLocaleUpperCase('tr-TR');
  const found = MONTHS_TR.find(m => upper.includes(m));
  if (found) return found;
  const flat = upper.replace(/İ/g, 'I').replace(/ı/g, 'i');
  if (flat.includes('POLITASIS')) {
    const m = String(fileName || '').match(/^\d+[-.]\d{1,2}[-.](\d{1,2})/);
    if (m) {
      const mo = parseInt(m[1], 10);
      if (mo >= 1 && mo <= 12) return MONTHS_TR[mo - 1];
    }
  }
  return upper;
}

export { MONTHS_TR };