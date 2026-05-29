import { createClientFromRequest } from "npm:@base44/sdk@0.8.25";

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await base44.auth.me();

        if (!user) {
            return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { selectedMonth, selectedYear } = await req.json();

        if (!selectedMonth || !selectedYear) {
            return Response.json({ error: "Ay ve yıl bilgisi gerekli." }, { status: 400 });
        }

        // PolicyType -> main_category haritası
        const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
        const policyTypeCategoryMap = new Map();
        for (const pt of policyTypes) {
            policyTypeCategoryMap.set(pt.id, pt.main_category || "Diğer Branşlar");
        }

        const mm = String(selectedMonth).padStart(2, '0');
        const prefix = `${selectedYear}-${mm}`; // tanzim_tarihi format: YYYY-MM-DD

        // Tüm kayıtları sayfalı şekilde çek
        let allRecords = [];
        let skip = 0;
        const pageSize = 500;
        while (true) {
            const batch = await base44.asServiceRole.entities.PolicyRecord.list('-created_date', pageSize, skip);
            if (!batch || batch.length === 0) break;
            allRecords = allRecords.concat(batch);
            if (batch.length < pageSize) break;
            skip += pageSize;
        }

        // Seçilen aya göre filtrele (tanzim_tarihi YYYY-MM ile başlıyorsa)
        const monthRecords = allRecords.filter(r => {
            const t = r.extracted_data?.tanzim_tarihi;
            return typeof t === 'string' && t.startsWith(prefix);
        });

        // company -> mainCategory -> { policyCount, totalPremium }
        const reportData = new Map();
        const categoryTotals = new Map(); // mainCategory -> { policyCount, totalPremium }

        for (const record of monthRecords) {
            const companyName = record.company_name || "Bilinmeyen Şirket";
            const mainCategory = policyTypeCategoryMap.get(record.policy_type_id) || "Diğer Branşlar";
            const ed = record.extracted_data || {};
            const premium = Number(ed.brüt_prim ?? ed.prim ?? ed.prim_tutarı ?? 0) || 0;

            if (!reportData.has(mainCategory)) reportData.set(mainCategory, new Map());
            const catMap = reportData.get(mainCategory);
            if (!catMap.has(companyName)) catMap.set(companyName, { policyCount: 0, totalPremium: 0 });
            const stats = catMap.get(companyName);
            stats.policyCount += 1;
            stats.totalPremium += premium;

            if (!categoryTotals.has(mainCategory)) categoryTotals.set(mainCategory, { policyCount: 0, totalPremium: 0 });
            const ct = categoryTotals.get(mainCategory);
            ct.policyCount += 1;
            ct.totalPremium += premium;
        }

        const result = Array.from(reportData).map(([mainCategory, catMap]) => ({
            mainCategory,
            totalPolicyCount: categoryTotals.get(mainCategory).policyCount,
            totalPremium: categoryTotals.get(mainCategory).totalPremium,
            companies: Array.from(catMap)
                .map(([companyName, stats]) => ({
                    companyName,
                    policyCount: stats.policyCount,
                    totalPremium: stats.totalPremium
                }))
                .sort((a, b) => b.totalPremium - a.totalPremium)
        })).sort((a, b) => b.totalPremium - a.totalPremium);

        return Response.json({ success: true, totalRecords: monthRecords.length, data: result });

    } catch (error) {
        console.error("getMonthlyPolicyStats hatası:", error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});