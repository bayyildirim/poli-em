import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Layers } from 'lucide-react';

const formatCurrency = (val) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 }).format(val || 0);

const slugify = (name) => 'bransard-' + String(name).replace(/\s+/g, '-').toLocaleLowerCase('tr-TR');

export default function MonthlyCategoryCard({ category }) {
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
              <Badge className="bg-red-50 text-red-600 hover:bg-red-50">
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
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground text-xs">
              <th className="text-left font-medium px-4 py-2">Şirket</th>
              <th className="text-right font-medium px-4 py-2">Adet</th>
              <th className="text-right font-medium px-4 py-2">İptal Adet</th>
              <th className="text-right font-medium px-4 py-2">İptal Prim</th>
              <th className="text-right font-medium px-4 py-2">Net Prim</th>
            </tr>
          </thead>
          <tbody>
            {category.companies.map((c) => (
              <tr key={c.companyName} className="border-b last:border-0 hover:bg-muted/30">
                <td className="px-4 py-2 font-medium">{c.companyName}</td>
                <td className="px-4 py-2 text-right">{c.policyCount}</td>
                <td className="px-4 py-2 text-right text-red-600">{c.cancelCount || ''}</td>
                <td className="px-4 py-2 text-right tabular-nums text-red-600">{c.cancelCount ? formatCurrency(c.cancelPremium) : ''}</td>
                <td className="px-4 py-2 text-right tabular-nums font-medium">{formatCurrency(c.totalPremium)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}