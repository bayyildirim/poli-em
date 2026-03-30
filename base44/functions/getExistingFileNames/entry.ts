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

    // Dosyaları teker teker kontrol et (filter array query desteklemediği için)
    const existingNames = new Set();
    
    for (const fileName of fileNames) {
      const records = await base44.asServiceRole.entities.PolicyRecord.filter(
        { file_name: fileName },
        null,
        1
      );
      if (records && records.length > 0) {
        existingNames.add(fileName);
      }
    }
    
    return Response.json({
      existing_file_names: Array.from(existingNames)
    });
  } catch (error) {
    console.error('getExistingFileNames error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});