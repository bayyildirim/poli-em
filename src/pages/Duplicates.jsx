import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2, RefreshCw, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { getPendingDuplicates } from '@/lib/pendingDuplicates';
import PolicyDetailModal from '@/components/PolicyDetailModal';
import PendingDuplicatesPanel from '@/components/policies/PendingDuplicatesPanel';
import { useNavigate } from 'react-router-dom';

export default function Duplicates() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedRecord, setSelectedRecord] = useState(null);

  const { data: allRecords = [], isLoading: loading } = useQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });
  const { data: companies = [] } = useQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list(null, 1000) });
  const { data: policyTypes = [] } = useQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list(null, 1000) });

  const loadData = async () => {
    await queryClient.invalidateQueries({ queryKey: ['policyRecords'] });
  };

  const pendingDuplicates = useMemo(() => getPendingDuplicates(allRecords), [allRecords]);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-full">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/policies')}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-lg md:text-3xl lg:text-4xl font-bold text-foreground">Mükerrer Kayıtlar</h1>
            <p className="text-muted-foreground text-[10px] md:text-sm mt-0.5">
              {loading
                ? 'Yükleniyor...'
                : pendingDuplicates.length > 0
                  ? `${pendingDuplicates.length} olası mükerrer kayıt onayınızı bekliyor`
                  : 'Onay bekleyen mükerrer kayıt yok'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Yenile
          </Button>
        </div>
      </div>

      {loading ? (
        <Card className="app-card bg-card">
          <CardContent className="py-16 text-center text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
            <p className="text-sm">Yükleniyor...</p>
          </CardContent>
        </Card>
      ) : pendingDuplicates.length === 0 ? (
        <Card className="app-card bg-card">
          <CardContent className="py-16 text-center text-muted-foreground">
            <CheckCircle2 className="w-10 h-10 mx-auto mb-3 text-emerald-500/80" />
            <p className="text-sm font-medium text-foreground">Onay bekleyen olası mükerrer kayıt bulunmuyor.</p>
          </CardContent>
        </Card>
      ) : (
        <PendingDuplicatesPanel
          records={allRecords}
          onView={setSelectedRecord}
          onDelete={async (rec) => {
            await base44.entities.PolicyRecord.delete(rec.id);
            queryClient.setQueryData(['policyRecords'], (prev = []) => prev.filter(r => r.id !== rec.id));
            toast.success('Mükerrer kayıt silindi');
          }}
        />
      )}

      {selectedRecord && (
        <PolicyDetailModal
          record={selectedRecord}
          policyTypes={policyTypes}
          companies={companies}
          typeGroups={{}}
          globalMainTypes={[]}
          onClose={() => setSelectedRecord(null)}
          onRefresh={loadData}
        />
      )}
    </div>
  );
}