import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  
  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Get global main types from UserSettings
    const settings = await base44.asServiceRole.entities.UserSettings.filter({
      user_email: user.email,
      page: 'companies'
    });

    let globalMainTypes = [];
    if (settings && settings.length > 0) {
      // Try type_groups first
      if (settings[0].type_groups) {
        const groups = JSON.parse(settings[0].type_groups);
        globalMainTypes = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'tr'));
      }
      // Fallback to column_groups
      if (globalMainTypes.length === 0 && settings[0].column_groups) {
        const groups = JSON.parse(settings[0].column_groups);
        globalMainTypes = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'tr'));
      }
    }

    if (globalMainTypes.length === 0) {
      return Response.json({
        error: 'No global main types defined. Please set up main types on Companies page first.',
        deletedCount: 0
      }, { status: 400 });
    }

    // Get all policy types
    const allPolicyTypes = await base44.asServiceRole.entities.PolicyType.list();
    
    // Find types that are NOT in globalMainTypes
    const typesToDelete = allPolicyTypes.filter(pt => {
      const ptName = String(pt.name || '').trim();
      return !globalMainTypes.some(gt => {
        const gtName = String(gt || '').trim();
        return gtName === ptName;
      });
    });

    if (typesToDelete.length === 0) {
      return Response.json({
        success: true,
        message: 'No types to delete. All policy types match global main types.',
        deletedCount: 0
      });
    }

    const typeIdsToDelete = typesToDelete.map(t => t.id);

    // Delete associated PolicyRecords first
    let deletedRecordsCount = 0;
    for (const typeId of typeIdsToDelete) {
      const records = await base44.asServiceRole.entities.PolicyRecord.filter({
        policy_type_id: typeId
      }, null, 10000);
      
      for (const record of records) {
        await base44.asServiceRole.entities.PolicyRecord.delete(record.id);
        deletedRecordsCount++;
      }
    }

    // Delete the policy types
    for (const type of typesToDelete) {
      await base44.asServiceRole.entities.PolicyType.delete(type.id);
    }

    return Response.json({
      success: true,
      message: `Deleted ${typesToDelete.length} policy types and ${deletedRecordsCount} associated policy records.`,
      deletedTypes: typesToDelete.map(t => t.name),
      deletedRecordsCount,
      deletedTypesCount: typesToDelete.length
    });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});