import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Layers } from 'lucide-react';

const formatCurrency = (val) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(val || 0);

const slugify = (name) => 'bransard-' + String(name).replace(/\s+/g, '-').toLocaleLowerCase('tr-TR');

const DEFAULT_HEADERS = {
  company: 'Şirket',
  policyCount: 'Adet',
  cancelCount: 'İptal Adet',
  cancelPremium: 'İptal Prim',
  netPremium: 'Net Prim',
};

export default function MonthlyCategoryCard({ category, headers = DEFAULT_HEADERS }) {
  return (
    <Card id={slugify(category.mainCategory)} className="border-0 shadow-sm overflow-hidden transition-all duration-300 scroll-mt-24">
      <CardHeader className="pb-3 bg-muted/40">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            {category.mainCategory}
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline">{category.totalPolicyCount} poliçe</Badge>
            {category.totalCancelCount > 0 && (
              <Badge className="bg-muted/40 text-red-600 hover:bg-red-50">
                {category.totalCancelCount} iptal
              </Badge>
            )}
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
              {formatCurrency(category.totalPremium)}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-muted-foreground text-[10px] uppercase">
              <th className="text-left font-medium px-2 py-1.5">{headers.company}</th>
              <th className="text-right font-medium px-1 py-1.5">{headers.policyCount}</th>
              <th className="text-right font-medium px-1 py-1.5">{headers.cancelCount}</th>
              <th className="text-right font-medium px-2 py-1.5">{headers.cancelPremium}</th>
              <th className="text-right font-medium px-2 py-1.5">{headers.netPremium}</th>
            </tr>
          </thead>
          <tbody>
            {category.companies.map((c) => (
              <tr key={c.companyName} className="border-b last:border-0 hover:bg-muted/30">
                <td className="px-2 py-1.5 font-medium">{c.companyName}</td>
                <td className="px-1 py-1.5 text-right">{c.policyCount}</td>
                <td className="px-1 py-1.5 text-right text-red-600">{c.cancelCount || ''}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-red-600 whitespace-nowrap">{c.cancelCount ? formatCurrency(c.cancelPremium) : ''}</td>
                <td className="px-2 py-1.5 text-right tabular-nums font-medium whitespace-nowrap">{formatCurrency(c.totalPremium)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}