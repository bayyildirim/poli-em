import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { policyTypeName } = await req.json();

    if (!policyTypeName) {
      return Response.json({ error: 'Poliçe türü adı gerekli' }, { status: 400 });
    }

    const mainCategories = ['Trafik', 'Kasko', 'DASK', 'Konut', 'Sağlık', 'İşyeri', 'İMM', 'FK', 'Sorumluluk', 'Nakliyat', 'Hayat', 'Seyahat'];

    const response = await base44.integrations.Core.InvokeLLM({
      prompt: `Aşağıdaki sigorta poliçe türü adını, verilen ana kategorilerden birine sınıflandır. Sadece kategori adını döndür, başka bir şey yazma.

Poliçe Türü: "${policyTypeName}"

Ana Kategoriler: ${mainCategories.join(', ')}

Cevap:`,
      model: 'gpt_5_mini'
    });

    const suggested = response.trim();
    const isValid = mainCategories.includes(suggested);

    return Response.json({
      suggested: isValid ? suggested : mainCategories[0],
      confidence: isValid ? 'high' : 'low'
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});