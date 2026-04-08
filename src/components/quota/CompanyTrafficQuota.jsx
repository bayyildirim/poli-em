import React, { useState, useMemo, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, CheckCircle, Target, Loader2, Gauge } from 'lucide-react';
import { toast } from 'sonner';

export const loadQuotasFromDB = async () => {
  const records = await base44.entities.TrafficQuota.list();
  const quotas = {};
  records.forEach(r => { quotas[r.company_id] = r.quota_value || ''; });
  return quotas;
};

export const saveQuotaToDB = async (companyId, value) => {
  const existing = await base44.entities.TrafficQuota.filter({ company_id: companyId });
  if (existing.length > 0) {
    await base44.entities.TrafficQuota.update(existing[0].id, { quota_value: value });
  } else {
    await base44.entities.TrafficQuota.create({ company_id: companyId, quota_value: value });
  }
};

// Legacy support
export const loadQuotas = () => {
  try { return JSON.parse(localStorage.getItem('quotaTracking_trafficQuotas') || '{}'); } catch { return {}; }
};

export default function CompanyTrafficQuota({ companies, records, getDashboardTypeName, getPrimTRY, loading, formatPrim, hideNumbers, quotas, onQuotasChange, getRecordDate }) {
  const mask = (val) => hideNumbers ? '•••••' : val;

  const resolveRecordDate = getRecordDate || ((record) => {
    const data = record?.extracted_data || {};
    const dateStr = data['tanzim_tarihi'] || data['düzenleme_tarihi'] || data['duzenleme_tarihi'] || data['baslangic_tarihi'] || data['başlangıç_tarihi'] || '';
    if (!dateStr) return null;
    const date = new Date(dateStr);
    return Number.isNaN(date.getTime()) ? null : date;
  });

  const [startDate] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [endDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [minProductionThreshold, setMinProductionThreshold] = useState('');
  const [minCountThreshold, setMinCountThreshold] = useState('');

  // Load thresholds from DB on mount
  useEffect(() => {
    base44.entities.AppSettings.filter({ key: 'quota_min_production_threshold' }).then(res => {
      if (res.length > 0) setMinProductionThreshold(res[0].value || '');
    }).catch(() => {});
    base44.entities.AppSettings.filter({ key: 'quota_min_count_threshold' }).then(res => {
      if (res.length > 0) setMinCountThreshold(res[0].value || '');
    }).catch(() => {});
  }, []);

  const thresholdTimerRef = React.useRef(null);
  const countTimerRef = React.useRef(null);

  const saveSettingToDB = async (key, value) => {
    const existing = await base44.entities.AppSettings.filter({ key });
    if (existing.length > 0) {
      await base44.entities.AppSettings.update(existing[0].id, { value });
    } else {
      await base44.entities.AppSettings.create({ key, value });
    }
  };

  const handleThresholdChange = (value) => {
    const cleaned = value.replace(/[^0-9.,]/g, '');
    setMinProductionThreshold(cleaned);
    clearTimeout(thresholdTimerRef.current);
    thresholdTimerRef.current = setTimeout(() => {
      saveSettingToDB('quota_min_production_threshold', cleaned);
      toast.success(`Min Trafik: %${cleaned || '—'} kaydedildi`);
    }, 800);
  };
  const handleCountThresholdChange = (value) => {
    const cleaned = value.replace(/[^0-9]/g, '');
    setMinCountThreshold(cleaned);
    clearTimeout(countTimerRef.current);
    countTimerRef.current = setTimeout(() => {
      saveSettingToDB('quota_min_count_threshold', cleaned);
      toast.success(`Min Adet: ${cleaned || '—'} kaydedildi`);
    }, 800);
  };

  const minThresholdNum = parseFloat(minProductionThreshold);
  const hasMinThreshold = !isNaN(minThresholdNum) && minThresholdNum > 0;
  const minCountNum = parseInt(minCountThreshold);
  const hasMinCount = !isNaN(minCountNum) && minCountNum > 0;

  const companyData = useMemo(() => {
    const completed = records.filter(r => {
      if (r.extraction_status !== 'completed') return false;
      const recordDate = resolveRecordDate(r);
      if (startDate) {
        if (!recordDate) return false;
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (recordDate < start) return false;
      }
      if (endDate) {
        if (!recordDate) return false;
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (recordDate > end) return false;
      }
      return true;
    });

    const grandTotalPrim = completed.reduce((sum, r) => sum + getPrimTRY(r), 0);

    return companies.map(c => {
      const companyRecords = completed.filter(r => r.company_id === c.id);
      const totalPrim = companyRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);
      const trafikPrim = companyRecords
        .filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik')
        .reduce((sum, r) => sum + getPrimTRY(r), 0);
      const trafikOran = totalPrim !== 0 ? (trafikPrim / totalPrim) * 100 : 0;
      const productionShare = grandTotalPrim !== 0 ? (totalPrim / grandTotalPrim) * 100 : 0;
      const quota = quotas[c.id] != null ? quotas[c.id] : '';
      const quotaNum = parseFloat(quota);
      const isOverQuota = !isNaN(quotaNum) && quotaNum > 0 && trafikOran > quotaNum;
      // Düşük üretim: trafik oranı < min eşik VEYA trafik poliçe sayısı < min adet
      const isLowShare = hasMinThreshold && trafikOran < minThresholdNum;
      const trafikCount = companyRecords.filter(r => getDashboardTypeName(r.policy_type_name) === 'Trafik').length;
      const isLowCount = hasMinCount && trafikCount < minCountNum;
      const isLowProduction = isLowShare || isLowCount;

      return {
        id: c.id,
        name: c.name,
        totalPrim,
        trafikPrim,
        trafikOran,
        productionShare,
        quota,
        isOverQuota,
        isLowProduction,
        policyCount: companyRecords.length,
        trafikCount,
      };
    })
    .filter(c => c.policyCount > 0)
    .sort((a, b) => b.trafikOran - a.trafikOran);
  }, [companies, records, getDashboardTypeName, getPrimTRY, quotas, hasMinThreshold, minThresholdNum, hasMinCount, minCountNum]);

  const overQuotaCount = companyData.filter(c => c.isOverQuota && !c.isLowProduction).length;
  const warnQuotaCount = companyData.filter(c => c.isOverQuota && c.isLowProduction).length;

  const saveTimerRef = React.useRef({});

  const handleQuotaChange = (companyId, value) => {
    const cleaned = value.replace(/[^0-9.,]/g, '');
    onQuotasChange({ ...quotas, [companyId]: cleaned });
    // Debounced save to DB
    clearTimeout(saveTimerRef.current[companyId]);
    saveTimerRef.current[companyId] = setTimeout(() => {
      saveQuotaToDB(companyId, cleaned);
    }, 800);
  };

  if (loading) {
    return (
      <Card className="border-0 shadow-sm">
        <CardContent className="py-16 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-primary" />
            <CardTitle className="text-base font-semibold">Şirket Trafik Oranı Kota Takibi</CardTitle>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {overQuotaCount > 0 && (
              <Badge variant="destructive" className="gap-1">
                <AlertTriangle className="w-3 h-3" />
                {overQuotaCount} aşım
              </Badge>
            )}
            {warnQuotaCount > 0 && (
              <Badge className="bg-amber-100 text-amber-700 border-amber-200 gap-1">
                <Gauge className="w-3 h-3" />
                {warnQuotaCount} izinli
              </Badge>
            )}
            {overQuotaCount === 0 && warnQuotaCount === 0 && companyData.some(c => c.quota !== '') && (
              <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 gap-1">
                <CheckCircle className="w-3 h-3" />
                Tüm şirketler kota içinde
              </Badge>
            )}
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Min Trafik:</span>
              <div className="relative">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={minProductionThreshold}
                  onChange={(e) => handleThresholdChange(e.target.value)}
                  placeholder="—"
                  className="w-16 h-7 text-center text-xs font-semibold tabular-nums"
                />
                {minProductionThreshold !== '' && <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground pointer-events-none">%</span>}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Min Adet:</span>
              <Input
                type="text"
                inputMode="numeric"
                value={minCountThreshold}
                onChange={(e) => handleCountThresholdChange(e.target.value)}
                placeholder="—"
                className="w-16 h-7 text-center text-xs font-semibold tabular-nums"
              />
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th className="py-3 px-4 text-left text-xs font-bold text-muted-foreground uppercase tracking-wider">Şirket</th>
                <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider w-20">Poliçe</th>
                <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider">Toplam Prim</th>
                <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider w-24">Üretim Payı</th>
                <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider w-20">Trafik</th>
                <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider">Trafik Primi</th>
                <th className="py-3 px-4 text-right text-xs font-bold text-muted-foreground uppercase tracking-wider w-28">Trafik Oranı</th>
                <th className="py-3 px-4 text-center text-xs font-bold text-muted-foreground uppercase tracking-wider w-32">Kota Sınırı (%)</th>
                <th className="py-3 px-4 text-center text-xs font-bold text-muted-foreground uppercase tracking-wider w-24">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {companyData.map(c => {
                const quotaNum = parseFloat(c.quota);
                const hasQuota = !isNaN(quotaNum) && quotaNum > 0;
                const isHardOver = c.isOverQuota && !c.isLowProduction;
                const isSoftOver = c.isOverQuota && c.isLowProduction;
                const rowBg = isHardOver ? 'bg-red-50/70 hover:bg-red-50' : isSoftOver ? 'bg-amber-50/50 hover:bg-amber-50/70' : 'hover:bg-muted/30';
                const barColor = isHardOver ? 'bg-gradient-to-r from-red-400 to-red-500' : isSoftOver ? 'bg-gradient-to-r from-amber-400 to-amber-500' : 'bg-gradient-to-r from-blue-400 to-blue-500';
                const textColor = isHardOver ? 'text-red-600' : isSoftOver ? 'text-amber-600' : c.trafikOran > 0 ? 'text-foreground' : 'text-muted-foreground';
                const nameColor = isHardOver ? 'text-red-700' : isSoftOver ? 'text-amber-700' : 'text-foreground';
                const inputCls = isHardOver ? 'border-red-300 bg-red-50 text-red-700 focus-visible:ring-red-400' : isSoftOver ? 'border-amber-300 bg-amber-50 text-amber-700 focus-visible:ring-amber-400' : '';
                return (
                  <tr
                    key={c.id}
                    className={`transition-colors ${rowBg}`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {isHardOver && <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />}
                        {isSoftOver && <Gauge className="w-4 h-4 text-amber-500 shrink-0" />}
                        <span className={`font-bold text-base ${nameColor}`}>
                          {c.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-base">{mask(String(c.policyCount))}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-base">{mask(formatPrim(c.totalPrim))}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-base text-muted-foreground">
                      {hideNumbers ? '•••••' : `%${c.productionShare.toFixed(1)}`}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-base text-blue-600">{mask(String(c.trafikCount))}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-base text-blue-600">{mask(formatPrim(c.trafikPrim))}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="flex-1 max-w-[80px] h-2 rounded-full bg-muted/60 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${Math.min(Math.abs(c.trafikOran), 100)}%` }}
                          />
                        </div>
                        <span className={`font-bold tabular-nums text-base ${textColor}`}>
                          {hideNumbers ? '•••••' : `%${c.trafikOran.toFixed(1)}`}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex justify-center">
                        <div className="relative">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={c.quota}
                            onChange={(e) => handleQuotaChange(c.id, e.target.value)}
                            placeholder="—"
                            className={`w-20 h-8 text-center text-sm font-semibold tabular-nums ${inputCls}`}
                          />
                          {c.quota !== '' && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">%</span>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {!hasQuota ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : isHardOver ? (
                        <Badge variant="destructive" className="text-[10px] gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          AŞIM
                        </Badge>
                      ) : isSoftOver ? (
                        <Badge className="bg-amber-100 text-amber-700 border-amber-200 text-[10px] gap-1">
                          <Gauge className="w-3 h-3" />
                          İZİNLİ
                        </Badge>
                      ) : (
                        <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-[10px] gap-1">
                          <CheckCircle className="w-3 h-3" />
                          OK
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}