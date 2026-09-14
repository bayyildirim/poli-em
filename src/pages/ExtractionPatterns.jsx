import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Pencil, Trash2, Loader2, Regex } from 'lucide-react';
import { toast } from 'sonner';
import PatternFormDialog from '@/components/patterns/PatternFormDialog';
import { fieldLabel } from '@/components/patterns/patternFields';

export default function ExtractionPatterns() {
  const [patterns, setPatterns] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [mainTypes, setMainTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setLoading(true);
    const [p, c, t] = await Promise.all([
      base44.entities.ExtractionPattern.list('priority', 200),
      base44.entities.Company.list(),
      base44.entities.PolicyType.list(),
    ]);
    setPatterns(p);
    setCompanies(c);
    setMainTypes([...new Set(t.map(x => x.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')));
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Bu kalıbı silmek istiyor musunuz?')) return;
    await base44.entities.ExtractionPattern.delete(id);
    toast.success('Kalıp silindi');
    load();
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
            <Regex className="w-5 h-5 text-primary" /> Kalıp Tanımları (Kredisiz Eğitim)
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Buraya eklediğiniz regex kalıpları, kredisiz çıkarımda dahili kurallardan önce uygulanır.
          </p>
        </div>
        <Button onClick={() => setEditing({})} className="gap-2">
          <Plus className="w-4 h-4" /> Yeni Kalıp
        </Button>
      </div>

      <Card className="app-card">
        <CardHeader><CardTitle className="text-base">Tanımlı Kalıplar ({patterns.length})</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
          ) : patterns.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Henüz kalıp tanımlanmadı.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Alan</TableHead>
                    <TableHead>Şirket</TableHead>
                    <TableHead>Ana Tür</TableHead>
                    <TableHead>Kalıp</TableHead>
                    <TableHead>Tip</TableHead>
                    <TableHead className="text-right">İşlem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {patterns.map(p => (
                    <TableRow key={p.id}>
                      <TableCell className="font-semibold text-xs">{fieldLabel(p.field_key)}</TableCell>
                      <TableCell className="text-xs">{p.company_name || <Badge variant="secondary">Tümü</Badge>}</TableCell>
                      <TableCell className="text-xs">{p.policy_type_name || <Badge variant="secondary">Tümü</Badge>}</TableCell>
                      <TableCell className="font-mono text-[11px] max-w-[360px] break-all">{p.pattern}</TableCell>
                      <TableCell className="text-xs">{p.value_type || 'text'}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(p)}>
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600" onClick={() => handleDelete(p.id)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <PatternFormDialog
          pattern={editing.id ? editing : null}
          companies={companies}
          mainTypes={mainTypes}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}