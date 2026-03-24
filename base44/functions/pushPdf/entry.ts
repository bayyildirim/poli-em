import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// This endpoint is called by the local Python watcher script.
// Auth: shared secret passed as X-Agent-Token header.

Deno.serve(async (req) => {
  const agentToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incoming = req.headers.get('x-agent-token');

  if (!agentToken || incoming !== agentToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { branch_id, company_id, policy_type_id, file_name, file_base64 } = body;

  if (!branch_id || !company_id || !policy_type_id || !file_name || !file_base64) {
    return Response.json({ error: 'Eksik parametreler: branch_id, company_id, policy_type_id, file_name, file_base64 gerekli' }, { status: 400 });
  }

  try {
    // Fetch related names for denormalization
    const [branches, companies, policyTypes] = await Promise.all([
      base44.asServiceRole.entities.Branch.filter({ id: branch_id }),
      base44.asServiceRole.entities.Company.filter({ id: company_id }),
      base44.asServiceRole.entities.PolicyType.filter({ id: policy_type_id }),
    ]);

    const branch = branches[0];
    const company = companies[0];
    const policyType = policyTypes[0];

    if (!branch || !company || !policyType) {
      return Response.json({ error: 'Şube, şirket veya poliçe türü bulunamadı' }, { status: 404 });
    }

    // Convert base64 to binary and upload
    const binaryStr = atob(file_base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'application/pdf' });

    const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file: blob });

    // Create policy record
    const record = await base44.asServiceRole.entities.PolicyRecord.create({
      branch_id,
      branch_name: branch.name,
      company_id,
      company_name: company.name,
      policy_type_id,
      policy_type_name: policyType.name,
      file_name,
      file_url,
      extraction_status: 'pending',
      uploaded_by: 'watcher-agent',
    });

    // Trigger extraction
    base44.asServiceRole.functions.invoke('extractPdfData', {
      record_id: record.id,
      file_url,
      policy_type_id,
    }).catch(console.error);

    return Response.json({ success: true, record_id: record.id });
  } catch (error) {
    console.error('pushPdf error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});