import { Card, CardContent } from '@/components/ui/card';
import { AlertTriangle } from 'lucide-react';

export default function UnmatchedBankList({ transactions, formatTL }) {
  if (transactions.length === 0) return null;

  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">
            Eşleşmeyen Banka Hareketleri ({transactions.length})
          </h3>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {transactions.map(transaction => (
            <div key={transaction.id} className="flex items-baseline justify-between gap-3 text-sm border-b border-border pb-1.5">
              <div className="min-w-0">
                <p className="truncate text-foreground">{transaction.description || 'Açıklama yok'}</p>
                <p className="text-xs text-muted-foreground">{transaction.transaction_date || transaction.period}</p>
              </div>
              <span className="tabular-nums font-semibold text-foreground shrink-0">{formatTL(transaction.amount)}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}