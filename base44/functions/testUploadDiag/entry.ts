// testUploadDiag: Yükleme hattını adım adım izole etmek için tanı fonksiyonu.
// SDK 0.8.25 + dummyReq → asServiceRole (bu private app'te kanıtlı çalışan desen).
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');
  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const dummyReq = new Request(req.url, { headers: req.headers });
  const base44 = createClientFromRequest(dummyReq);

  const steps = [];
  const step = async (label, fn, timeoutMs = 15000) => {
    const t0 = Date.now();
    try {
      const to = new Promise((_, rej) => setTimeout(() => rej(new Error('LOCAL_TIMEOUT')), timeoutMs));
      const result = await Promise.race([fn(), to]);
      steps.push({ label, ok: true, ms: Date.now() - t0 });
      return result;
    } catch (e) {
      steps.push({ label, ok: false, ms: Date.now() - t0, err: e.message });
      throw e;
    }
  };

  try {
    const body = await req.json();
    const branchId = body.branch_id || '6a26b6605deb9e51d0722c6c';

    await step('1_appsettings', () => base44.asServiceRole.entities.AppSettings.filter({ key: 'working_mode' }));
    await step('2_branch', () => base44.asServiceRole.entities.Branch.filter({ id: branchId }));
    await step('3_dup_check', () => base44.asServiceRole.entities.PolicyRecord.filter({ file_name: 'ZZDIAG-NOEXIST.PDF' }, null, 10));

    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a]);
    let file = new File([new Blob([bytes], { type: 'application/pdf' })], 'ZZDIAG.PDF', { type: 'application/pdf' });
    const { file_url } = await step('4_upload', () => base44.asServiceRole.integrations.Core.UploadFile({ file }), 30000);

    // Taze client ile write
    file = null;
    const postReq = new Request(req.url, { headers: req.headers });
    const base44Post = createClientFromRequest(postReq);
    const created = await step('5_create_fresh', () => base44Post.asServiceRole.entities.PolicyRecord.create({
      branch_id: branchId, file_name: 'ZZDIAG-CREATE.PDF', folder_path: 'ZZDIAG', extraction_status: 'pending', uploaded_by: 'diag', file_url,
    }), 20000);
    if (created?.id) {
      const delReq = new Request(req.url, { headers: req.headers });
      const base44Del = createClientFromRequest(delReq);
      await step('6_cleanup', () => base44Del.asServiceRole.entities.PolicyRecord.delete(created.id), 15000);
    }

    return Response.json({ steps });
  } catch (e) {
    return Response.json({ steps, error: e.message });
  }
});