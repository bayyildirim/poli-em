import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  try {
    const body = await req.json();
    const fileNames = body.file_names || [];

    if (!Array.isArray(fileNames) || fileNames.length === 0) {
      return Response.json({ existing_file_names: [] });
    }

    // Tüm dosya adlarını bir kere getir, memory'de kontrol et (pagination ile)
    const allRecords = [];
    let skip = 0;
    const pageSize = 5000;
    let hasMore = true;
    
    while (hasMore) {
      const batch = await base44.asServiceRole.entities.PolicyRecord.list(null, pageSize, skip);
      if (!batch || batch.length === 0) {
        hasMore = false;
      } else {
        allRecords.push(...batch);
        skip += pageSize;
        hasMore = batch.length === pageSize;
      }
    }
    const existingNames = new Set(
      allRecords
        .filter(r => r.file_name)
        .map(r => r.file_name)
    );
    
    const found = fileNames.filter(f => existingNames.has(f));
    
    return Response.json({
      existing_file_names: found
    });
  } catch (error) {
    console.error('getExistingFileNames error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});