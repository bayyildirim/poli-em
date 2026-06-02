import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

    // Her zeyil ismini prim durumuna göre grupla
    const zeyilStats = new Map();
    
    zeyilRecords.forEach(record => {
      const originalName = String(record.extracted_data.police_zeyil_adi).trim();
      if (!originalName) return;
      
      const normalizedName = originalName.toLocaleLowerCase('tr-TR');
      
      if (!zeyilStats.has(normalizedName)) {
        zeyilStats.set(normalizedName, {
          originalName: originalName,
          plus: 0,
          minus: 0,
          zero: 0,
          total: 0
        });
      }
      
      const stats = zeyilStats.get(normalizedName);
      stats.total++;
      
      const brutPrim = parseFloat(record.extracted_data?.brüt_prim || record.extracted_data?.brut_prim || 0);
      
      if (!brutPrim || brutPrim === 0) {
        stats.zero++;
      } else if (brutPrim < 0) {
        stats.minus++;
      } else {
        stats.plus++;
      }
    });
    
    // Her zeyil ismini en sık görülen prim durumuna göre sınıflandır
    const plusNames = [];
    const minusNames = [];
    const zeroNames = [];
    
    zeyilStats.forEach((stats, normalized) => {
      const plusRatio = stats.plus / stats.total;
      const minusRatio = stats.minus / stats.total;
      const zeroRatio = stats.zero / stats.total;
      
      // En yüksek oranı bul (min %50 güven)
      const maxRatio = Math.max(plusRatio, minusRatio, zeroRatio);
      
      if (maxRatio >= 0.5) {
        if (plusRatio === maxRatio) {
          plusNames.push(stats.originalName);
        } else if (minusRatio === maxRatio) {
          minusNames.push(stats.originalName);
        } else {
          zeroNames.push(stats.originalName);
        }
      } else {
        // Karışık durum - en yaygın olanı kullan
        if (stats.plus > stats.minus && stats.plus > stats.zero) {
          plusNames.push(stats.originalName);
        } else if (stats.minus > stats.plus && stats.minus > stats.zero) {
          minusNames.push(stats.originalName);
        } else {
          zeroNames.push(stats.originalName);
        }
      }
    });
    
    // Yeni yapıyı oluştur
    const newZeyilTypes = {
      plus: {
        label: 'Artı Primli',
        canonical_names: {}
      },
      minus: {
        label: 'Eksi Primli',
        canonical_names: {}
      },
      zero: {
        label: 'Pirimsiz',
        canonical_names: {}
      }
    };
    
    // Her zeyil ismini canonical_name olarak ekle
    plusNames.forEach(name => {
      newZeyilTypes.plus.canonical_names[name] = [];
    });
    
    minusNames.forEach(name => {
      newZeyilTypes.minus.canonical_names[name] = [];
    });
    
    zeroNames.forEach(name => {
      newZeyilTypes.zero.canonical_names[name] = [];
    });
    
    // Kullanıcı ayarlarını güncelle
    const settings = await base44.entities.UserSettings.filter({ user_email: user.email });
    const payload = { zeyil_type_groups: JSON.stringify(newZeyilTypes) };
    
    if (settings && settings.length > 0) {
      await base44.entities.UserSettings.update(settings[0].id, payload);
    } else {
      await base44.entities.UserSettings.create({ 
        user_email: user.email, 
        page: 'policies', 
        ...payload 
      });
    }
    
    return Response.json({
      success: true,
      message: 'Zeyil tanımları prim durumuna göre güncellendi',
      stats: {
        plus: { count: plusNames.length, names: plusNames.slice(0, 15) },
        minus: { count: minusNames.length, names: minusNames.slice(0, 15) },
        zero: { count: zeroNames.length, names: zeroNames.slice(0, 15) }
      },
      totalZeyilTypes: plusNames.length + minusNames.length + zeroNames.length,
      details: {
        totalZeyilRecords: zeyilRecords.length,
        uniqueZeyilNames: zeyilStats.size
      }
    });
    
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});