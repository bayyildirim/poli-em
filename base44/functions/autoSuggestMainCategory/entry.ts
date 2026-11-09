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

    const { event, data } = await req.json();

    // Only process if main_category is not set
    if (data?.main_category) {
      return Response.json({ skipped: true });
    }

    const policyTypeName = data?.name;
    if (!policyTypeName) {
      return Response.json({ error: 'Policy type name required' }, { status: 400 });
    }

    // Get LLM suggestion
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
    const finalCategory = isValid ? suggested : mainCategories[0];

    // Update the policy type with the suggested category
    await base44.asServiceRole.entities.PolicyType.update(event.entity_id, {
      main_category: finalCategory
    });

    return Response.json({ 
      success: true, 
      suggested: finalCategory,
      confidence: isValid ? 'high' : 'low'
    });
  } catch (error) {
    console.error('Error in autoSuggestMainCategory:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});