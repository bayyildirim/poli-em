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
        // Ay aralığı: YYYY-MM-01 (dahil) .. sonraki ayın 01'i (hariç)
        const startStr = `${selectedYear}-${mm}-01`;
        const nextMonth = Number(selectedMonth) === 12 ? 1 : Number(selectedMonth) + 1;
        const nextYear = Number(selectedMonth) === 12 ? Number(selectedYear) + 1 : Number(selectedYear);
        const endStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;

        // Sadece seçilen ayın kayıtlarını DB seviyesinde tanzim_tarihi'ne göre çek
        const filterQuery = {
            'extracted_data.tanzim_tarihi': { $gte: startStr, $lt: endStr }
        };

        // Şube kapsamı: admin ve MERKEZ tüm şubeleri, diğer kullanıcılar kendi şubelerini görür
        const isAllBranches = user.role === 'admin' || (user.branch_name || user.data?.branch_name) === 'MERKEZ';
        if (!isAllBranches) {
            const allowedBranches = [
                user.branch_id || user.data?.branch_id,
                ...(user.extra_branch_ids || user.data?.extra_branch_ids || [])
            ].filter(Boolean);
            filterQuery.branch_id = { $in: allowedBranches };
        }

        let monthRecords = [];
        let skip = 0;
        const pageSize = 500;
        while (true) {
            const batch = await base44.asServiceRole.entities.PolicyRecord.filter(filterQuery, '-created_date', pageSize, skip);
            if (!batch || batch.length === 0) break;
            monthRecords = monthRecords.concat(batch);
            if (batch.length < pageSize) break;
            skip += pageSize;
        }

        // category -> company -> { policyCount, totalPremium }
        const reportData = new Map();
        const categoryTotals = new Map();

        for (const record of monthRecords) {
            const companyName = record.company_name || "Bilinmeyen Şirket";
            const category = policyTypeNameMap.get(record.policy_type_id) || record.policy_type_name || "Tanımsız Ana Tür";
            const ed = record.extracted_data || {};
            const premium = Number(ed.brüt_prim ?? ed.prim ?? ed.prim_tutarı ?? 0) || 0;

            const isCancel = premium < 0;

            if (!reportData.has(category)) reportData.set(category, new Map());
            const catMap = reportData.get(category);
            if (!catMap.has(companyName)) catMap.set(companyName, { policyCount: 0, policyPremium: 0, cancelCount: 0, cancelPremium: 0 });
            const stats = catMap.get(companyName);

            if (!categoryTotals.has(category)) categoryTotals.set(category, { policyCount: 0, policyPremium: 0, cancelCount: 0, cancelPremium: 0 });
            const ct = categoryTotals.get(category);

            if (isCancel) {
                stats.cancelCount += 1;
                stats.cancelPremium += premium;
                ct.cancelCount += 1;
                ct.cancelPremium += premium;
            } else {
                stats.policyCount += 1;
                stats.policyPremium += premium;
                ct.policyCount += 1;
                ct.policyPremium += premium;
            }
        }

        const result = Array.from(reportData).map(([category, catMap]) => {
            // Üretimi olmayan şirketleri sıfır primle ekle
            for (const name of allCompanyNames) {
                if (!catMap.has(name)) {
                    catMap.set(name, { policyCount: 0, policyPremium: 0, cancelCount: 0, cancelPremium: 0 });
                }
            }
            const ct = categoryTotals.get(category);
            return {
                mainCategory: category,
                totalPolicyCount: ct.policyCount,
                totalCancelCount: ct.cancelCount,
                totalCancelPremium: ct.cancelPremium,
                // Net = poliçe primi + iptal primi (iptal zaten negatif)
                totalPremium: ct.policyPremium + ct.cancelPremium,
                companies: Array.from(catMap)
                    .map(([companyName, stats]) => ({
                        companyName,
                        policyCount: stats.policyCount,
                        cancelCount: stats.cancelCount,
                        cancelPremium: stats.cancelPremium,
                        totalPremium: stats.policyPremium + stats.cancelPremium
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