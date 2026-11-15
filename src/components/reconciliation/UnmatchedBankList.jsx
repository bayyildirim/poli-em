import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, EyeOff, RotateCcw, Sparkles } from 'lucide-react';
import { isOwnOrNonCommissionBankTx } from '@/lib/reconciliationUtils';

export default function UnmatchedBankList({
  transactions = [],
  ignoredTransactions = [],
  companies = [],
  formatTL,
  onAssignCompany,
  onIgnore,
  onBulkIgnore,
  onRestore,
}) {
  const [showIgnored, setShowIgnored] = useState(false);

  const autoHideCandidates = useMemo(
    () => transactions.filter(t => isOwnOrNonCommissionBankTx(t.description)),
    [transactions]
  );

  if (transactions.length === 0 && ignoredTransactions.length === 0) return null;

  const list = showIgnored ? ignoredTransactions : transactions;

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">
              {showIgnored
                ? `Gizlenen Komisyon Dışı Hareketler (${ignoredTransactions.length})`
                : `Eşleşmeyen Banka Hareketleri (${transactions.length})`}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!showIgnored && autoHideCandidates.length > 0 && onBulkIgnore && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1.5"
                onClick={() => onBulkIgnore(autoHideCandidates.map(t => t.id))}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                İç Transfer / Kredi Hareketlerini Gizle ({autoHideCandidates.length})
              </Button>
            )}
            {ignoredTransactions.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs text-muted-foreground"
                onClick={() => setShowIgnored(v => !v)}
              >
                {showIgnored ? `Eşleşmeyenlere Dön (${transactions.length})` : `Gizlenenler (${ignoredTransactions.length})`}
              </Button>
            )}
          </div>
        </div>

        {list.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center">
            Bu görünümde gösterilecek banka hareketi kalmadı.
          </p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {list.map(transaction => (
              <div key={transaction.id} className="flex flex-wrap items-center justify-between gap-2 text-sm border-b border-border pb-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="truncate text-foreground font-medium" title={transaction.description}>
                    {transaction.description || 'Açıklama yok'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {transaction.transaction_date || transaction.period}
                    {transaction.file_name ? ` • ${transaction.file_name}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <span className="tabular-nums font-bold text-foreground">{formatTL(transaction.amount)}</span>

                  {!showIgnored && onAssignCompany && companies.length > 0 && (
                    <Select onValueChange={(companyId) => onAssignCompany(transaction, companyId)}>
                      <SelectTrigger className="h-7 w-40 text-xs bg-background">
                        <SelectValue placeholder="Şirkete bağla..." />
                      </SelectTrigger>
                      <SelectContent>
                        {companies.map(c => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {showIgnored ? (
                    onRestore && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs px-2 gap-1"
                        onClick={() => onRestore(transaction)}
                      >
                        <RotateCcw className="w-3 h-3" /> Geri Al
                      </Button>
                    )
                  ) : (
                    onIgnore && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs px-2 gap-1 text-muted-foreground hover:text-foreground"
                        title="Komisyon dışı hareket olarak gizle"
                        onClick={() => onIgnore(transaction)}
                      >
                        <EyeOff className="w-3.5 h-3.5" /> Gizle
                      </Button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}