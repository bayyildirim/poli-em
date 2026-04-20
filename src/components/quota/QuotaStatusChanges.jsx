import React, { useMemo, useEffect, useState } from 'react';

const STATUS_TEXT = { green: 'yeşile', yellow: 'sarıya', red: 'kırmızıya' };
const STATUS_DOT = { green: 'bg-emerald-500', yellow: 'bg-amber-500', red: 'bg-red-500' };

function getStatus(trafikOran, quota, isLowShare, isLowCount) {
  const quotaNum = parseFloat(quota);
  const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
  if (!hasQuota) return null;
  if (quotaNum >= 100) return 'green';
  const isOver = trafikOran > quotaNum;
  if (!isOver) return 'green';
  // Sarı: TO > Kota VE TP < eşik VE Adet < eşik
  if (isLowShare && isLowCount) return 'yellow';
  return 'red';
}

function getTodayStr() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
}

// Bugünün başlangıcındaki durumu hesapla (bugün eklenen/güncellenen kayıtlar HARİÇ)
function computeBaselineStatuses(filteredRecords, displayBranches, displayCompanies, quotas, getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum) {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  // Bugün oluşturulan kayıtları hariç tut — günün başındaki durumu simüle et
  const baselineRecords = filteredRecords.filter(r => {
    const created = r.created_date ? new Date(r.created_date) : null;
    if (created && created >= todayStart) return false;
    return true;
  });

  const branchTotals = {};
  displayBranches.forEach(branch => {
    const recs = baselineRecords.filter(r => r.branch_id === branch.id);
    branchTotals[branch.id] = recs.reduce((s, r) => s + getPrimTRY(r), 0);
  });

  const statuses = {};
  const isSatisZeyilFn = (r) => {
    if (r.document_type !== 'Zeyil') return false;
    const zt = String(r.zeyil_type || '').toLocaleLowerCase('tr-TR');
    return zt.includes('satış') || zt.includes('satis');
  };
  const isPoliceFn = (r) => r.document_type !== 'Zeyil';
  const calcCountFn = (trafikRecs) => Math.max(0, trafikRecs.filter(isPoliceFn).length - trafikRecs.filter(isSatisZeyilFn).length);

  displayCompanies.forEach(company => {
    displayBranches.forEach(branch => {
      const recs = baselineRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
      const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
      const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
      const trafikCount = calcCountFn(trafikRecs);
      const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
      const branchTotal = branchTotals[branch.id] || 0;
      const trafikPayOrani = branchTotal > 0 ? (trafikPrim / branchTotal) * 100 : 0;
      const isLowShare = hasMinThreshold && trafikPayOrani < minThresholdNum;
      const isLowCount = hasMinCount && trafikCount < minCountNum;
      const status = getStatus(trafikOran, quotas[company.id], isLowShare, isLowCount);
      if (status) statuses[`${company.id}__${branch.id}`] = status;
    });
  });
  return statuses;
}

export default function QuotaStatusChanges({
  filteredRecords, displayBranches, displayCompanies, quotas,
  getDashboardTypeName, getPrimTRY, minThresholdNum, hasMinThreshold, minCountNum, hasMinCount,
}) {
  const isSatisZeyil = (r) => {
    if (r.document_type !== 'Zeyil') return false;
    const zt = String(r.zeyil_type || '').toLocaleLowerCase('tr-TR');
    return zt.includes('satış') || zt.includes('satis');
  };
  const isPolice = (r) => r.document_type !== 'Zeyil';
  const calcTrafikCount = (trafikRecs) => {
    return Math.max(0, trafikRecs.filter(isPolice).length - trafikRecs.filter(isSatisZeyil).length);
  };

  // Branch totals for trafikPayOranı calculation
  const branchTotals = useMemo(() => {
    const totals = {};
    displayBranches.forEach(branch => {
      const recs = filteredRecords.filter(r => r.branch_id === branch.id);
      totals[branch.id] = recs.reduce((s, r) => s + getPrimTRY(r), 0);
    });
    return totals;
  }, [filteredRecords, displayBranches, getPrimTRY]);

  const currentStatuses = useMemo(() => {
    const statuses = {};
    displayCompanies.forEach(company => {
      displayBranches.forEach(branch => {
        const recs = filteredRecords.filter(r => r.branch_id === branch.id && r.company_id === company.id);
        const totalPrim = recs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikRecs = recs.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik');
        const trafikPrim = trafikRecs.reduce((s, r) => s + getPrimTRY(r), 0);
        const trafikCount = calcTrafikCount(trafikRecs);
        const trafikOran = totalPrim > 0 ? (Math.max(0, trafikPrim) / totalPrim) * 100 : 0;
        const branchTotal = branchTotals[branch.id] || 0;
        const trafikPayOrani = branchTotal > 0 ? (trafikPrim / branchTotal) * 100 : 0;
        const isLowShare = hasMinThreshold && trafikPayOrani < minThresholdNum;
        const isLowCount = hasMinCount && trafikCount < minCountNum;
        const status = getStatus(trafikOran, quotas[company.id], isLowShare, isLowCount);
        if (status) statuses[`${company.id}__${branch.id}`] = status;
      });
    });
    return statuses;
  }, [filteredRecords, displayBranches, displayCompanies, quotas, getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, branchTotals]);

  // Baseline: bugün eklenen kayıtlar HARİÇ tutularak günün başındaki durum hesaplanır
  const baseline = useMemo(() => {
    return computeBaselineStatuses(
      filteredRecords, displayBranches, displayCompanies, quotas,
      getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum
    );
  }, [filteredRecords, displayBranches, displayCompanies, quotas, getDashboardTypeName, getPrimTRY, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  const companyMap = {};
  displayCompanies.forEach(c => { companyMap[c.id] = c.name; });
  const branchMap = {};
  displayBranches.forEach(b => { branchMap[b.id] = b.name; });

  const changes = useMemo(() => {
    const result = [];
    Object.entries(currentStatuses).forEach(([key, cur]) => {
      const prev = baseline[key];
      if (prev && prev !== cur) {
        const [companyId, branchId] = key.split('__');
        result.push({ key, company: companyMap[companyId] || companyId, branch: branchMap[branchId] || branchId, from: prev, to: cur });
      }
    });
    // Baseline'da olmayan ama şimdi olan (yeni hücre) — bugün oluşmuş demek
    Object.entries(currentStatuses).forEach(([key, cur]) => {
      if (!baseline[key]) {
        const [companyId, branchId] = key.split('__');
        // Yeni hücre, baseline'da yoktu — bu bugün eklenen poliçelerle oluştu
        result.push({ key, company: companyMap[companyId] || companyId, branch: branchMap[branchId] || branchId, from: null, to: cur });
      }
    });
    const priority = { red: 0, yellow: 1, green: 2 };
    result.sort((a, b) => (priority[a.to] ?? 3) - (priority[b.to] ?? 3));
    return result;
  }, [currentStatuses, baseline, companyMap, branchMap]);

  const today = getTodayStr();
  const [yy, mm, dd] = today.split('-');
  const todayLabel = `${dd}.${mm}.${yy}`;

  if (changes.length === 0) {
    return (
      <div className="text-xs text-muted-foreground py-2">
        <span>Bugün ({todayLabel}) renk değişimi yok</span>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-bold text-foreground">Bugün Değişenler ({todayLabel}) — {changes.length} değişim</span>
      </div>
      <ul className="space-y-0.5">
        {changes.map(c => (
          <li key={c.key} className="flex items-center gap-2 text-xs text-foreground py-0.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[c.to]}`} />
            <span>
              <strong>{c.branch}</strong> — <strong>{c.company}</strong> kotası {c.from ? (
                <><span className={`inline-block w-2 h-2 rounded-full ${STATUS_DOT[c.from]} align-middle mx-0.5`} /> → </>) : 'yeni: '}
              <strong className={c.to === 'red' ? 'text-red-600' : c.to === 'yellow' ? 'text-amber-600' : 'text-emerald-600'}>{STATUS_TEXT[c.to]}</strong> döndü
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}