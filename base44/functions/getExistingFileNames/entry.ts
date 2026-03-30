import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeFilename = (name) => {
  if (!name) return '';
  // Watcher.py ile uyumlu: trim + lowercase
  return name.trim().toLowerCase();
};

const toTitleCase = (name) => {
  if (!name) return '';
  return name
    .trim()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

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

    // Tüm dosya adlarını bir kere getir, memory'de kontrol et (normalize ile karşılaştır, Title Case olarak döndür)
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list(null, 5000) || [];
    const existingMap = new Map(
      allRecords
        .filter(r => r.file_name)
        .map(r => [normalizeFilename(r.file_name), toTitleCase(r.file_name)])
    );
    
    const found = fileNames.filter(f => 
     existingMap.has(normalizeFilename(f))
    );

    // Veritabanında olan orijinal adları döndür
    const existingOriginal = found.map(f => existingMap.get(normalizeFilename(f)));

    return Response.json({
     existing_file_names: existingOriginal
    });
  } catch (error) {
    console.error('getExistingFileNames error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});