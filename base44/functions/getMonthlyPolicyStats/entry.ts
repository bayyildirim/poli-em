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

        // PolicyType -> ana tür adı haritası (ana türler PolicyType olarak tanımlı)
        const policyTypes = await base44.asServiceRole.entities.PolicyType.list();
        const policyTypeNameMap = new Map();
        for (const pt of policyTypes) {
            policyTypeNameMap.set(pt.id, pt.name || "Tanımsız Ana Tür");
        }

        // Tüm şirketler (üretimi olmasa bile sıfır göstermek için)
        const companies = await base44.asServiceRole.entities.Company.list();
        const allCompanyNames = companies
            .filter(c => c.is_active !== false)
            .map(c => c.name)
            .filter(Boolean);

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

        // Seçilen aya göre filtrele
        const monthRecords = allRecords.filter(r => {
            const t = r.extracted_data?.tanzim_tarihi;
            return typeof t === 'string' && t.startsWith(prefix);
        });

        // category -> company -> { policyCount, totalPremium }
        const reportData = new Map();
        const categoryTotals = new Map();

        for (const record of monthRecords) {
            const companyName = record.company_name || "Bilinmeyen Şirket";
            const category = policyTypeNameMap.get(record.policy_type_id) || record.policy_type_name || "Tanımsız Ana Tür";
            const ed = record.extracted_data || {};
            const premium = Number(ed.brüt_prim ?? ed.prim ?? ed.prim_tutarı ?? 0) || 0;

            if (!reportData.has(category)) reportData.set(category, new Map());
            const catMap = reportData.get(category);
            if (!catMap.has(companyName)) catMap.set(companyName, { policyCount: 0, totalPremium: 0 });
            const stats = catMap.get(companyName);
            stats.policyCount += 1;
            stats.totalPremium += premium;

            if (!categoryTotals.has(category)) categoryTotals.set(category, { policyCount: 0, totalPremium: 0 });
            const ct = categoryTotals.get(category);
            ct.policyCount += 1;
            ct.totalPremium += premium;
        }

        const result = Array.from(reportData).map(([category, catMap]) => {
            // Üretimi olmayan şirketleri sıfır primle ekle
            for (const name of allCompanyNames) {
                if (!catMap.has(name)) {
                    catMap.set(name, { policyCount: 0, totalPremium: 0 });
                }
            }
            return {
                mainCategory: category,
                totalPolicyCount: categoryTotals.get(category).policyCount,
                totalPremium: categoryTotals.get(category).totalPremium,
                companies: Array.from(catMap)
                    .map(([companyName, stats]) => ({
                        companyName,
                        policyCount: stats.policyCount,
                        totalPremium: stats.totalPremium
                    }))
                    .sort((a, b) => b.totalPremium - a.totalPremium)
            };
        }).sort((a, b) => b.totalPremium - a.totalPremium);

        return Response.json({ success: true, totalRecords: monthRecords.length, data: result });

    } catch (error) {
        console.error("getMonthlyPolicyStats hatası:", error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});