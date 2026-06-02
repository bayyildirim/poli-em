import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    return Response.json({ fields: STANDARD_EXTRACTION_FIELDS });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

const STANDARD_EXTRACTION_FIELDS = [
  { key: 'police_zeyil_adi', label: 'POLİÇE/ZEYİL', type: 'text', extraction_hint: 'Poliçe mi zeyil mi? Yenileme No ≥1 ise Poliçe.', is_required: false },
  { key: 'zeyil_konusu', label: 'ZEYİL KONUSU', type: 'text', extraction_hint: 'Zeyil nedeni/açıklaması.', is_required: false },
  { key: 'tanzim_tarihi', label: 'TANZİM', type: 'date', extraction_hint: 'Düzenlenme tarihi.', is_required: true },
  { key: 'baslangic_tarihi', label: 'BAŞLANGIÇ', type: 'date', extraction_hint: 'Sigorta başlangıcı.', is_required: false },
  { key: 'adi_soyadi', label: 'SİGORTALI', type: 'text', extraction_hint: 'Sigortalı adı soyadı.', is_required: false },
  { key: 'sigortali_adi', label: 'SİGORTALI ADI', type: 'text', extraction_hint: 'Sigortalı adı.', is_required: false },
  { key: 'police_no', label: 'POLİÇE NO', type: 'text', extraction_hint: 'Sadece rakamlar.', is_required: false },
  { key: 'plaka', label: 'PLAKA', type: 'text', extraction_hint: 'Araç plakası.', is_required: false },
  { key: 'arac_plaka', label: 'ARAÇ PLAKASI', type: 'text', extraction_hint: 'Araç plakası.', is_required: false },
  { key: 'zeyil_no', label: 'ZEYİL NO', type: 'text', extraction_hint: 'Zeyil no (zeyillerde 0 olamaz).', is_required: false },
  { key: 'prim', label: 'PRİM', type: 'currency', extraction_hint: 'Prim. İade varsa negatif.', is_required: false },
  { key: 'brüt_prim', label: 'BRÜT PRİM', type: 'currency', extraction_hint: 'Brüt prim. İade varsa negatif.', is_required: false },
  { key: 'prim_tutarı', label: 'PRİM TUTARI', type: 'currency', extraction_hint: 'Prim tutarı.', is_required: false },
  { key: 'para_birimi', label: 'PARA BİRİMİ', type: 'text', extraction_hint: 'Para birimi.', is_required: true },
  { key: 'kur', label: 'DÖVİZ KURU', type: 'number', extraction_hint: 'Döviz kuru.', is_required: true },
  { key: 'indirimler', label: 'İNDİRİMLER', type: 'text', extraction_hint: 'İndirimler.', is_required: false }
];