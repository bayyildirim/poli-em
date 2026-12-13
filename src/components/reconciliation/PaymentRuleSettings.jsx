import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { foldTr, paymentOffsetMonths, periodLabel, shiftPeriod } from '@/lib/reconciliationUtils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import CompanyLogo from '@/components/CompanyLogo';
import { Loader2 } from 'lucide-react';

const RULE_OPTIONS = [0, 1, 2, 3, 4, 5, 6];
const ruleText = (n) => (n === 0 ? 'Aynı ay' : `${n} ay sonra`);

export default function PaymentRuleSettings({ companies = [], period }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [savingId, setSavingId] = useState(null);

  const offsetByName = {};
  companies.forEach(c => {
    if (!c.name) return;
    const n = Number(c.payment_offset_months);
    if (c.payment_offset_months !== null && c.payment_offset_months !== undefined && c.payment_offset_months !== '' && Number.isFinite(n)) {
      offsetByName[foldTr(c.name)] = n;
    }
  });

  const saveCompany = async (company, data, message) => {
    setSavingId(company.id);
    await base44.entities.Company.update(company.id, data);
    await queryClient.invalidateQueries({ queryKey: ['companies'] });
    setSavingId(null);
    toast.success(`${company.name} ${message}`);
  };

  const handleOffset = (company, value) => saveCompany(
    company,
    { payment_offset_months: value === 'default' ? null : Number(value) },
    'kuralı güncellendi',
  );

  const handleSchedule = (company, value) => saveCompany(
    company,
    { payment_schedule: value },
    value === 'weekly_tuesday' ? 'haftalık (Salı) ödemeye alındı' : 'aylık ödemeye alındı',
  );

  const sorted = [...companies].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'tr'));

  return (
    <div className="space-y-3">
      <div className="rounded-xl border bg-card p-4">
        <h2 className="text-base font-bold text-foreground">Şirket Bazlı Komisyon Yatma Kuralı</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Komisyon belgesinin ait olduğu ay ile paranın bankaya yattığı ay arasındaki farkı şirket bazında belirleyin.
          Seçili komisyon dönemi: <span className="font-semibold text-foreground">{periodLabel(period)}</span>
        </p>
        {!isAdmin && (
          <p className="text-xs font-semibold text-amber-600 mt-2">Bu ayarları yalnızca yöneticiler değiştirebilir.</p>
        )}
      </div>

      <div className="rounded-xl border bg-card divide-y divide-border">
        {sorted.length === 0 && (
          <div className="p-6 text-sm text-muted-foreground">Kayıtlı şirket bulunamadı.</div>
        )}
        {sorted.map(c => {
          const stored = c.payment_offset_months;
          const hasValue = stored !== null && stored !== undefined && stored !== '';
          const value = hasValue ? String(Number(stored)) : 'default';
          const effective = paymentOffsetMonths(c.name, offsetByName);
          const isWeekly = c.payment_schedule === 'weekly_tuesday';
          const schedule = isWeekly ? 'weekly_tuesday' : 'monthly';
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <CompanyLogo name={c.name} url={c.logo_url} className="h-7 w-7 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-foreground truncate">{c.name}</div>
                  {!hasValue && <div className="text-[11px] text-muted-foreground">Varsayılan kural uygulanıyor</div>}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Select value={schedule} onValueChange={(v) => handleSchedule(c, v)} disabled={!isAdmin || savingId === c.id}>
                  <SelectTrigger className="h-8 w-[150px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Aylık</SelectItem>
                    <SelectItem value="weekly_tuesday">Haftalık (Salı)</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={value} onValueChange={(v) => handleOffset(c, v)} disabled={!isAdmin || savingId === c.id || isWeekly}>
                  <SelectTrigger className="h-8 w-[150px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Varsayılan</SelectItem>
                    {RULE_OPTIONS.map(n => (
                      <SelectItem key={n} value={String(n)}>{ruleText(n)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {savingId === c.id && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
              </div>

              <div className="text-xs text-muted-foreground whitespace-nowrap">
                {isWeekly
                  ? 'Haftalık: cumartesi dahil üretim sonraki Salı ödenir'
                  : `${periodLabel(period)} komisyonu → ${periodLabel(shiftPeriod(period, effective))} banka`}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-muted-foreground">
        Varsayılan: Türkiye Sigorta için aynı ay, diğer şirketler için sonraki ay kabul edilir.
      </p>
    </div>
  );
}