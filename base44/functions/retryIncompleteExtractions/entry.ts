import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    
    // İşlem süre sınırına (timeout) takılmamak için her çalışmada maksimum 5 kayıt alıyoruz
    const pendingRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'pending' }, null, 5);
    const failedRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'failed' }, null, 5);
    const processingRecords = await base44.asServiceRole.entities.PolicyRecord.filter({ extraction_status: 'processing' }, null, 5);
    
    // Aktif işlemleri bölmemek için sadece 10 dakikadan uzun süredir "İşleniyor" durumunda olanları al
    const tenMinsAgo = Date.now() - 10 * 60 * 1000;
    const recordsToRetry = [...pendingRecords, ...failedRecords, ...processingRecords]
      .filter(r => r.extraction_status !== 'processing' || !r.updated_date || new Date(r.updated_date).getTime() < tenMinsAgo)
      .slice(0, 5);
    
    if (recordsToRetry.length === 0) {
      return Response.json({ message: "No incomplete records found." });
    }
    
    const results = [];
    
    for (const record of recordsToRetry) {
      console.log(`Retrying record: ${record.id}`);
      try {
        await base44.asServiceRole.functions.invoke('extractPdfData', {
          record_id: record.id,
          file_url: record.file_url,
          internal_secret: Deno.env.get('AGENT_SECRET_TOKEN')
        });
        results.push({ id: record.id, status: 'triggered' });
      } catch (err) {
        console.error(`Error triggering ${record.id}:`, err);
        results.push({ id: record.id, error: err.message });
      }
      
      // Yapay zeka hız limitlerine (rate limit) takılmamak için 2 saniye bekliyoruz
      await new Promise(r => setTimeout(r, 2000));
    }
    
    return Response.json({ processed: recordsToRetry.length, results });
  } catch (error) {
    console.error("Retry cron error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});