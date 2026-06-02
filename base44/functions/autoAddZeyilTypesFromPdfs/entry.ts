import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const ZEYIL_CATEGORIES = {
  plus: { label: 'Artı Primli', description: 'Prim tahakkuk eden zeyiller' },
  minus: { label: 'Eksi Primli', description: 'İade veya iptal zeyilleri' },
  zero: { label: 'Pirimsiz', description: 'Prim etkisi olmayan zeyiller' }
};

const normalizeText = (value = '') => String(value).trim().toLowerCase()
  .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
  .replace(/ö/g, 'o').replace(/ı/g, 'i').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]/g, '');

// Bozuk Türkçe karakterleri düzelt
const fixTurkishEncoding = (value) => {
  if (!value || typeof value !== 'string') return value;
  const replacements = [
    [/&Ccedil;/g, 'Ç'], [/&ccedil;/g, 'ç'],
    [/&Scedil;/g, 'Ş'], [/&scedil;/g, 'ş'],
    [/&#199;/g, 'Ç'], [/&#231;/g, 'ç'],
    [/&#350;/g, 'Ş'], [/&#351;/g, 'ş'],
    [/Åž/g, 'Ş'], [/Å\u009f/g, 'ş'],
    [/Äž/g, 'Ğ'], [/ÄŸ/g, 'ğ'],
    [/Ã–/g, 'Ö'], [/Ã¶/g, 'ö'],
    [/Ã¼/g, 'ü'], [/Ãœ/g, 'Ü'],
    [/GENIÖLETİLMİÖ/g, 'GENİŞLETİLMİŞ'],
    [/y\s+r\s+rl\s+k/g, 'yürürlük'],
  ];
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = result.replace(pattern, replacement);
  }
  return result;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Tüm poliçe kayıtlarını getir
    const allRecords = await base44.entities.PolicyRecord.list('', 50000);
    
    // Zeyil kayıtlarını filtrele
    const zeyilRecords = allRecords.filter(r => 
      r.document_type === 'Zeyil' && 
      r.extracted_data?.police_zeyil_adi &&
      r.extraction_status === 'completed'
    );

    // Mevcut kullanıcı ayarlarını getir
    const userSettings = await base44.entities.UserSettings.filter({ user_email: user.email });
    let zeyilGroups = {};
    if (userSettings && userSettings.length > 0 && userSettings[0].zeyil_type_groups) {
      try { zeyilGroups = JSON.parse(userSettings[0].zeyil_type_groups) || {}; } catch {}
    }

    // Yeni yapıyı oluştur (mevcut tanımları koru)
    const newZeyilTypes = {
      plus: zeyilGroups.plus || { label: 'Artı Primli', canonical_names: {} },
      minus: zeyilGroups.minus || { label: 'Eksi Primli', canonical_names: {} },
      zero: zeyilGroups.zero || { label: 'Pirimsiz', canonical_names: {} }
    };

    // PDF'lerden çıkan tüm zeyil türlerini topla
    const addedTypes = { plus: [], minus: [], zero: [] };
    
    zeyilRecords.forEach(record => {
      let zeyilName = String(record.extracted_data.police_zeyil_adi).trim();
      zeyilName = fixTurkishEncoding(zeyilName);
      if (!zeyilName) return;
      
      const normalizedRaw = normalizeText(zeyilName);
      
      // Genel "Zeyil" ifadesini atla
      if (normalizedRaw === 'zeyil' || normalizedRaw === 'police' || normalizedRaw === 'poliçe') return;
      
      // Zaten tanımlı mı kontrol et
      const alreadyExists = Object.values(newZeyilTypes).some((data) => {
        const canonicals = data?.canonical_names || {};
        return Object.keys(canonicals).some(c => normalizeText(c) === normalizedRaw)
          || Object.values(canonicals).some((aliases) => (aliases || []).some(a => normalizeText(a) === normalizedRaw));
      });
      
      if (alreadyExists) return;
      
      // Prim durumuna göre kategori belirle
      const brutPrim = parseFloat(record.extracted_data?.brüt_prim || record.extracted_data?.brut_prim || 0);
      let targetCategory = 'zero';
      if (brutPrim > 0) targetCategory = 'plus';
      else if (brutPrim < 0) targetCategory = 'minus';
      
      // Zeyil türünü ekle
      if (!newZeyilTypes[targetCategory].canonical_names[zeyilName]) {
        newZeyilTypes[targetCategory].canonical_names[zeyilName] = [];
        addedTypes[targetCategory].push(zeyilName);
      }
    });
    
    // Kullanıcı ayarlarını güncelle
    const payload = { zeyil_type_groups: JSON.stringify(newZeyilTypes) };
    
    if (userSettings && userSettings.length > 0) {
      await base44.entities.UserSettings.update(userSettings[0].id, payload);
    } else {
      await base44.entities.UserSettings.create({ 
        user_email: user.email, 
        page: 'policies', 
        ...payload 
      });
    }
    
    const totalAdded = addedTypes.plus.length + addedTypes.minus.length + addedTypes.zero.length;
    
    return Response.json({
      success: true,
      message: `PDF'lerden ${totalAdded} yeni zeyil türü otomatik olarak eklendi`,
      stats: {
        plus: { count: addedTypes.plus.length, names: addedTypes.plus.slice(0, 20) },
        minus: { count: addedTypes.minus.length, names: addedTypes.minus.slice(0, 20) },
        zero: { count: addedTypes.zero.length, names: addedTypes.zero.slice(0, 20) }
      },
      totalAdded,
      totalZeyilRecords: zeyilRecords.length
    });
    
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});