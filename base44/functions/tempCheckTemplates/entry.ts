import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const templates = await base44.asServiceRole.entities.PolicyTemplate.list();
  
  const targetTemplates = templates.filter(t => t.template_number && t.template_number.includes('HEP') && t.template_number.includes('TRAF'));
  
  return Response.json(targetTemplates.map(t => ({
    id: t.id,
    template_number: t.template_number,
    policy_type_name: t.policy_type_name,
    policy_type_id: t.policy_type_id,
    extracted_data_police_zeyil_adi: t.extracted_data?.police_zeyil_adi,
    document_type: t.document_type,
    zeyil_type: t.zeyil_type,
    nameHex: t.policy_type_name ? t.policy_type_name.split('').map(c => c.charCodeAt(0).toString(16)).join(' ') : null
  })));
});