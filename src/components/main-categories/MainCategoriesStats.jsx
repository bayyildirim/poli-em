import { Card, CardContent } from '@/components/ui/card';

export default function MainCategoriesStats({ count }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground">Toplam Ana Tür</p>
        <p className="text-3xl font-bold mt-1">{count}</p>
      </CardContent>
    </Card>
  );
}