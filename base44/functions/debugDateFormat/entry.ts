import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // Service-role okuması RLS'i atladığı için yalnızca adminlere açıktır.
  if (user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const records = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', 1);
    
    if (records.length === 0) {
      return Response.json({ message: 'Kayıt yok' });
    }

    const record = records[0];
    const createdDateStr = record.created_date;
    const date = new Date(createdDateStr);

    console.log('[DEBUG] Raw created_date string:', createdDateStr);
    console.log('[DEBUG] Parsed Date object:', date.toString());
    console.log('[DEBUG] ISO String:', date.toISOString());
    console.log('[DEBUG] getUTCHours:', date.getUTCHours());
    console.log('[DEBUG] getHours:', date.getHours());
    console.log('[DEBUG] Timezone offset minutes:', date.getTimezoneOffset());

    return Response.json({
      raw_string: createdDateStr,
      parsed_date: date.toString(),
      iso_string: date.toISOString(),
      utc_hours: date.getUTCHours(),
      local_hours: date.getHours(),
      timezone_offset_minutes: date.getTimezoneOffset(),
      record_id: record.id,
      file_name: record.file_name
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});