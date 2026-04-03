import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

function normalize(str) {
  return String(str || '')
    .trim()
    .toUpperCase()
    .replace(/İ/g, 'I')
    .replace(/Ş/g, 'S')
    .replace(/Ğ/g, 'G')
    .replace(/Ü/g, 'U')
    .replace(/Ö/g, 'O')
    .replace(/Ç/g, 'C')
    .replace(/[^A-Z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractNameFromFileName(fileName) {
  // Dosya adı formatı: "TARİH---İSİM SOYISIM ... ŞİRKET TÜR.PDF"
  // veya "NUMARA-İSİM SOYISIM ... .pdf"
  let name = String(fileName || '');
  
  // Uzantıyı kaldır
  name = name.replace(/\.pdf$/i, '');
  
  // "07-01---SELİM ŞAHİN QUICK HAYAT" veya "014-hatice Yildiz İmm Neova" formatı
  // Tarih/numara prefix'ini kaldır
  name = name.replace(/^\d{1,3}[-]\d{0,2}[-]*/, '').trim();
  name = name.replace(/^---/, '').trim();
  name = name.replace(/^-/, '').trim();
  
  // Bilinen sigorta/tür kelimelerini kaldır
  const removeWords = [
    'TRAFIK', 'TRAFİK', 'KASKO', 'DASK', 'KONUT', 'SAGLIK', 'SAĞLIK', 'HAYAT',
    'IMM', 'İMM', 'FK', 'SEYAHAT', 'NAKLIYAT', 'TRF', 'IPTAL', 'İPTAL',
    'ZEYLI', 'ZEYLİ', 'ZEYIL', 'ZEYİL', 'ZEYILNAME', 'ZEYİLNAME',
    'PLAKA', 'BEDEL', 'VADE', 'TECDIT', 'TECDİT', 'ADRES',
    'NEOVA', 'QUICK', 'SOMPO', 'ALLIANZ', 'ALLİANZ', 'ZURICH', 'ZURİCH',
    'ANKARA', 'CORPUS', 'DOGA', 'DOĞA', 'UNICO', 'UNİCO', 'MAPFRE',
    'TURKIYE', 'TÜRKİYE', 'ANADOLU', 'AXA', 'HDI', 'ERGO', 'GROUPAMA',
    'RAY', 'SEKER', 'ŞEKER', 'BEREKET', 'ETHICA', 'ETHİCA', 'HEPIYI',
    'HEPİYİ', 'AKSİGORTA', 'AKSIGORTA', 'GÜNEŞ', 'GUNES',
    'SİGORTA', 'SIGORTA',
    'POLİÇE', 'POLICE', 'POLİCE',
    'PDF', 'D41', 'D45', 'D50',
    '2025', '2026', '2024',
  ];
  
  const upper = name.toUpperCase();
  // Plaka pattern'i kaldır (16XXX999 veya 16 XXX 999)
  let cleaned = upper.replace(/\d{2}\s?[A-Z]{2,3}\s?\d{2,4}/g, ' ');
  
  // Bilinen kelimeleri kaldır
  for (const word of removeWords) {
    cleaned = cleaned.replace(new RegExp('\\b' + word + '\\b', 'gi'), ' ');
  }
  
  // Kalan sayıları kaldır
  cleaned = cleaned.replace(/\d+/g, ' ');
  cleaned = cleaned.replace(/[-_]/g, ' ');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  return cleaned;
}

function namesMatch(name1, name2) {
  const n1 = normalize(name1);
  const n2 = normalize(name2);
  
  if (!n1 || !n2) return true; // Boşsa karşılaştırılamaz
  if (n1 === n2) return true;
  
  // Kelime bazlı karşılaştır
  const words1 = n1.split(' ').filter(w => w.length > 1);
  const words2 = n2.split(' ').filter(w => w.length > 1);
  
  if (words1.length === 0 || words2.length === 0) return true;
  
  // En az bir ortak kelime varsa match
  const common = words1.filter(w => words2.includes(w));
  return common.length > 0;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || (user.role !== 'admin' && user.role !== 'operator')) {
      return Response.json({ error: 'Yetkisiz' }, { status: 403 });
    }

    // Tüm completed kayıtları çek
    let allRecords = [];
    let offset = 0;
    const batchSize = 200;
    while (true) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.filter(
        { extraction_status: 'completed' },
        '-created_date',
        batchSize,
        offset
      );
      allRecords = allRecords.concat(batch);
      if (batch.length < batchSize) break;
      offset += batchSize;
    }

    const mismatches = [];
    const maskedMismatches = [];

    for (const record of allRecords) {
      const extractedName = record.extracted_data?.adi_soyadi || record.extracted_data?.sigortali_adi || '';
      if (!extractedName || extractedName === 'null') continue;

      const fileNamePart = extractNameFromFileName(record.file_name);
      if (!fileNamePart || fileNamePart.length < 3) continue;

      if (!namesMatch(fileNamePart, extractedName)) {
        const isMasked = extractedName.includes('*');
        const policeNo = record.extracted_data?.police_no || record.extracted_data?.policeno || record.extracted_data?.yenileme_no || '';
        const entry = {
          no: policeNo,
          dosya: record.file_name,
          ai: extractedName,
          sube: record.branch_name,
          sirket: record.company_name,
        };
        if (isMasked) {
          maskedMismatches.push(entry);
        } else {
          mismatches.push(entry);
        }
      }
    }

    // Çok kompakt: sadece poliçe no listesi
    const noList = mismatches.map(m => m.no);
    return Response.json({
      toplam: allRecords.length,
      gercek: mismatches.length,
      police_nolari: noList,
      detay: mismatches.map(m => `${m.no};;${m.dosya};;${m.ai};;${m.sube};;${m.sirket}`),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});