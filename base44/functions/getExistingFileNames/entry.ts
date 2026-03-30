import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const normalizeFilename = (name) => {
  if (!name) return '';
  let normalized = String(name).trim().toLowerCase();
  // Sadece Türkçe karakterleri kaldır, diğerleri koru (watcher.py ile uyumlu)
  normalized = normalized.replace(/ş/g, 's')
                         .replace(/ğ/g, 'g')
                         .replace(/ü/g, 'u')
                         .replace(/ö/g, 'o')
                         .replace(/ı/g, 'i')
                         .replace(/ç/g, 'c');
  return normalized;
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

    // Tüm dosya adlarını bir kere getir, memory'de kontrol et (hem normalize hem orijinal)
    const allRecords = await base44.asServiceRole.entities.PolicyRecord.list() || [];
    const existingNormalizedNames = new Set(
      allRecords
        .filter(r => r.file_name)
        .map(r => normalizeFilename(r.file_name))
    );
    const existingOriginalNames = new Set(
      allRecords
        .filter(r => r.file_name)
        .map(r => r.file_name)
    );
    
    const found = fileNames.filter(f => 
      existingNormalizedNames.has(normalizeFilename(f)) || 
      existingOriginalNames.has(f)
    );
    
    return Response.json({
      existing_file_names: found
    });
  } catch (error) {
    console.error('getExistingFileNames error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});