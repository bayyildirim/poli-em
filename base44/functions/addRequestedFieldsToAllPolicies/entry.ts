import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const authUser = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
  if (!authUser) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (authUser.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const policyTypes = await base44.asServiceRole.entities.PolicyType.list('', 1000);
    
    const fieldsToAdd = [
      { key: "police_no", label: "Poliçe No", type: "text", extraction_hint: "Poliçe, Yenileme veya Zeyil Numarası" },
      { key: "plaka", label: "Plaka", type: "text", extraction_hint: "Araç Plakası (Eğer araçla ilgili değilse boş bırak)" },
      { key: "adi_soyadi", label: "Adı Soyadı", type: "text", extraction_hint: "Sigortalı veya Ettiren Adı Soyadı" },
      { key: "baslangic_tarihi", label: "Başlangıç Tarihi", type: "date", extraction_hint: "Poliçe başlangıç tarihi (YYYY-MM-DD)" },
      { key: "brüt_prim", label: "Brüt Prim", type: "number", extraction_hint: "Sadece sayısal değer (örn: 15000.50)" }
    ];

    let updatedCount = 0;
    let processedCount = 0;

    for (const pt of policyTypes) {
      processedCount++;
      let currentFields = pt.extraction_fields || [];
      let updated = false;

      for (const newField of fieldsToAdd) {
        // Zaten aynı key ile bir alan var mı kontrol et
        const existingField = currentFields.find(f => f.key === newField.key);
        if (!existingField) {
          currentFields.push(newField);
          updated = true;
        }
      }

      if (updated) {
        try {
          await base44.asServiceRole.entities.PolicyType.update(pt.id, { extraction_fields: currentFields });
          updatedCount++;
        } catch (e) {
          console.error(`Failed to update policy type ${pt.id}: ${e.message}`);
        }
        // Her güncellemeden sonra 1 saniye bekle
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    return Response.json({ success: true, updatedCount, processedCount });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});