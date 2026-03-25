import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const settings = await base44.entities.UserSettings.filter(
      { user_email: user.email, page: 'policies' },
      '',
      1
    );

    if (settings.length === 0) {
      return Response.json({ 
        message: 'Ayar bulunamadı',
        user_email: user.email
      });
    }

    const setting = settings[0];
    return Response.json({
      id: setting.id,
      user_email: setting.user_email,
      page: setting.page,
      column_groups: setting.column_groups,
      visible_columns: setting.visible_columns,
      type_groups: setting.type_groups,
      created_date: setting.created_date,
      updated_date: setting.updated_date
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});