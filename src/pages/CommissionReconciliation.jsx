import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { getPrimTRY, getRecordDateObj } from '@/lib/utils';
import { currentPeriod, matchCompanyByName, toAmount, toIsoDate, toPeriod } from '@/lib/reconciliationUtils';
import { Coins, FileSpreadsheet, Landmark, Loader2 } from 'lucide-react';
import PeriodSelector from '@/components/reconciliation/PeriodSelector';
import ImportCard from '@/components/reconciliation/ImportCard';
import ReconciliationSummary from '@/components/reconciliation/ReconciliationSummary';
import ReconciliationTable from '@/components/reconciliation/ReconciliationTable';
import UnmatchedBankList from '@/components/reconciliation/UnmatchedBankList';

const COMMISSION_SCHEMA = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      description: 'Belgedeki her şirket satırı',
      items: {
        type: 'object',
        properties: {
          company_name: { type: 'string', description: 'Sigorta şirketinin adı' },
          commission_amount: { type: 'number', description: 'O şirket için aylık komisyon tutarı (TL)' },
          period: { type: 'string', description: 'Belgenin dönemi (YYYY-MM)' },
          note: { type: 'string', description: 'Belgedeki açıklama' },
        },
      },
    },
  },
  required: ['rows'],
};

const BANK_SCHEMA = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      description: 'Hesap hareketi satırları',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Hareket tarihi' },
          description: { type: 'string', description: 'Hareket açıklaması' },
          amount: { type: 'number', description: 'Tutar; hesaba giren pozitif, hesaptan çıkan negatif' },
        },
      },
    },
  },
  required: ['rows'],
};

export default function CommissionReconciliation() {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(currentPeriod());
  const [busy, setBusy] = useState({ belge: false, program: false, banka: false });
  const [results, setResults] = useState({ belge: '', program: '', banka: '' });

  const { data: companies = [] } = useQuery({
    queryKey: ['companies'],
    queryFn: () => base44.entities.Company.list(),
  });
  const { data: allRecords = [] } = useQuery({
    queryKey: ['policyRecords'],
    queryFn: () => loadAllPolicyRecords(),
  });
  const { data: commissionRecords = [], isLoading: loadingCommissions } = useQuery({
    queryKey: ['commissionRecords', period],
    queryFn: () => base44.entities.CommissionRecord.filter({ period }, '-created_date', 500),
  });
  const { data: bankTransactions = [], isLoading: loadingBank } = useQuery({
    queryKey: ['bankTransactions', period],
    queryFn: () => base44.entities.BankTransaction.filter({ period }, '-transaction_date', 500),
  });

  const years = useMemo(() => {
    const set = new Set([Number(currentPeriod().slice(0, 4))]);
    allRecords.forEach(r => {
      const d = getRecordDateObj(r);
      if (d) set.add(d.getFullYear());
    });
    return [...set].sort((a, b) => b - a);
  }, [allRecords]);

  // Programdan gelen aylık üretim: tamamlanmış kayıtların prim toplamı
  const programProduction = useMemo(() => {
    const map = new Map();
    allRecords.forEach(r => {
      if (r.extraction_status !== 'completed') return;
      const d = getRecordDateObj(r);
      if (!d) return;
      const recordPeriod = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (recordPeriod !== period) return;
      const key = r.company_name || 'Tanımsız';
      const row = map.get(key) || { name: key, companyId: r.company_id || null, prim: 0 };
      row.prim += getPrimTRY(r);
      map.set(key, row);
    });
    return [...map.values()];
  }, [allRecords, period]);

  const rows = useMemo(() => {
    const map = new Map();
    const ensure = (name, companyId) => {
      const key = name || 'Tanımsız';
      if (!map.has(key)) map.set(key, { name: key, companyId: companyId || null, uretim: 0, belge: 0, program: 0, banka: 0 });
      const row = map.get(key);
      if (!row.companyId && companyId) row.companyId = companyId;
      return row;
    };

    programProduction.forEach(p => { ensure(p.name, p.companyId).uretim = p.prim; });
    commissionRecords.forEach(c => {
      const key = c.source === 'program' ? 'program' : 'belge';
      ensure(c.company_name, c.company_id)[key] += toAmount(c.amount);
    });
    bankTransactions.filter(t => t.amount > 0).forEach(t => {
      ensure(t.company_name, t.company_id).banka += toAmount(t.amount);
    });

    return [...map.values()].sort((a, b) => (b.belge - a.belge) || (b.uretim - a.uretim));
  }, [programProduction, commissionRecords, bankTransactions]);

  const totals = useMemo(() => ({
    uretim: rows.reduce((sum, r) => sum + r.uretim, 0),
    belge: rows.reduce((sum, r) => sum + r.belge, 0),
    program: rows.reduce((sum, r) => sum + r.program, 0),
    banka: rows.reduce((sum, r) => sum + r.banka, 0),
    belgeCount: commissionRecords.filter(c => c.source !== 'program').length,
    programCount: commissionRecords.filter(c => c.source === 'program').length,
    bankaCount: bankTransactions.filter(t => t.amount > 0).length,
  }), [rows, commissionRecords, bankTransactions]);

  const unmatchedBank = useMemo(
    () => bankTransactions.filter(t => !t.matched && t.amount > 0),
    [bankTransactions],
  );

  const formatTL = (value) => `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(value || 0)} ₺`;

  const extractRows = async (file, jsonSchema) => {
    const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
    const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in: 900 });
    const response = await base44.integrations.Core.ExtractDataFromUploadedFile({ file_url: signed_url, json_schema: jsonSchema });
    if (response?.status !== 'success') throw new Error(response?.details || 'Dosya okunamadı');
    if (Array.isArray(response.output)) return response.output;
    return Array.isArray(response.output?.rows) ? response.output.rows : [];
  };

  const importCommission = async (files, source) => {
    setBusy(b => ({ ...b, [source]: true }));
    try {
      let inserted = 0;
      for (const file of files) {
        const extracted = await extractRows(file, COMMISSION_SCHEMA);
        const payload = extracted.map(row => {
          const company = matchCompanyByName(row.company_name, companies);
          return {
            period: toPeriod(row.period) || period,
            source,
            company_id: company?.id || null,
            company_name: company?.name || String(row.company_name || '').trim() || 'Tanımsız',
            amount: toAmount(row.commission_amount ?? row.amount),
            note: row.note || null,
            file_name: file.name,
          };
        }).filter(row => row.amount !== 0);

        if (payload.length > 0) inserted += (await base44.entities.CommissionRecord.bulkCreate(payload)).length;
      }
      setResults(r => ({ ...r, [source]: `${files.length} dosya okundu, ${inserted} satır eklendi` }));
      await queryClient.invalidateQueries({ queryKey: ['commissionRecords', period] });
      toast.success(`${inserted} komisyon satırı eklendi`);
    } catch (error) {
      setResults(r => ({ ...r, [source]: `Yükleme başarısız: ${error?.message || 'bilinmeyen hata'}` }));
      toast.error('Dosya okunamadı');
    } finally {
      setBusy(b => ({ ...b, [source]: false }));
    }
  };

  const importBank = async (files) => {
    setBusy(b => ({ ...b, banka: true }));
    try {
      let inserted = 0;
      for (const file of files) {
        const extracted = await extractRows(file, BANK_SCHEMA);
        const payload = extracted.map(row => {
          const isoDate = toIsoDate(row.date);
          const company = matchCompanyByName(row.description, companies);
          return {
            period: isoDate ? isoDate.slice(0, 7) : period,
            transaction_date: isoDate,
            description: String(row.description || '').trim() || null,
            amount: toAmount(row.amount),
            company_id: company?.id || null,
            company_name: company?.name || null,
            matched: Boolean(company),
            file_name: file.name,
          };
        }).filter(row => row.amount !== 0);

        if (payload.length > 0) inserted += (await base44.entities.BankTransaction.bulkCreate(payload)).length;
      }
      setResults(r => ({ ...r, banka: `${files.length} dosya okundu, ${inserted} hareket eklendi` }));
      await queryClient.invalidateQueries({ queryKey: ['bankTransactions', period] });
      toast.success(`${inserted} banka hareketi eklendi`);
    } catch (error) {
      setResults(r => ({ ...r, banka: `Yükleme başarısız: ${error?.message || 'bilinmeyen hata'}` }));
      toast.error('Dosya okunamadı');
    } finally {
      setBusy(b => ({ ...b, banka: false }));
    }
  };

  const isLoading = loadingCommissions || loadingBank;

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 w-full mx-auto">
      <PeriodSelector period={period} onChange={setPeriod} years={years} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <ImportCard
          title="Şirket Komisyon Belgeleri"
          description="Şirketlerin aylık komisyon gider belgeleri"
          hint="Excel veya PDF"
          icon={FileSpreadsheet}
          busy={busy.belge}
          onFiles={(files) => importCommission(files, 'belge')}
          result={results.belge}
        />
        <ImportCard
          title="Program Komisyonu"
          description="Programdan alınan aylık üretim ve komisyon listesi"
          hint="Excel veya PDF"
          icon={Coins}
          busy={busy.program}
          onFiles={(files) => importCommission(files, 'program')}
          result={results.program}
        />
        <ImportCard
          title="Banka Hesap Hareketleri"
          description="Aylık banka hesap hareketleri"
          hint="Excel veya PDF"
          icon={Landmark}
          busy={busy.banka}
          onFiles={importBank}
          result={results.banka}
        />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <ReconciliationSummary totals={totals} formatTL={formatTL} />
          <ReconciliationTable rows={rows} totals={totals} formatTL={formatTL} />
          <UnmatchedBankList transactions={unmatchedBank} formatTL={formatTL} />
        </>
      )}
    </div>
  );
}