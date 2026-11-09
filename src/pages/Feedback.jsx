import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { MessageSquare, Loader2, Trash2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { safeHttpUrl } from '@/lib/safeUrl';

const TYPE_LABEL = { hata: 'Hata', eksik: 'Eksik', oneri: 'Öneri', diger: 'Diğer' };
const TYPE_COLOR = { hata: 'bg-red-100 text-red-700', eksik: 'bg-amber-100 text-amber-700', oneri: 'bg-blue-100 text-blue-700', diger: 'bg-muted/40 text-slate-600' };
const STATUS_LABEL = { acik: 'Açık', inceleniyor: 'İnceleniyor', cozuldu: 'Çözüldü', kapandi: 'Kapandı' };
const STATUS_COLOR = { acik: 'bg-red-100 text-red-700', inceleniyor: 'bg-amber-100 text-amber-700', cozuldu: 'bg-emerald-100 text-emerald-700', kapandi: 'bg-muted/40 text-slate-600' };

export default function Feedback() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); }, []);
  const isAdmin = user?.role === 'admin';

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['feedback'],
    queryFn: () => base44.entities.Feedback.list('-created_date', 500),
  });

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return items;
    return items.filter(i => i.status === statusFilter);
  }, [items, statusFilter]);

  const updateStatus = async (id, status) => {
    await base44.entities.Feedback.update(id, { status });
    queryClient.invalidateQueries({ queryKey: ['feedback'] });
  };

  const saveNote = async (id, admin_note) => {
    await base44.entities.Feedback.update(id, { admin_note });
    toast.success('Not kaydedildi');
    queryClient.invalidateQueries({ queryKey: ['feedback'] });
  };

  const remove = async (id) => {
    await base44.entities.Feedback.delete(id);
    toast.success('Silindi');
    queryClient.invalidateQueries({ queryKey: ['feedback'] });
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-primary" /> Geri Bildirimler
        </h1>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44 ml-auto"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm Durumlar</SelectItem>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Geri bildirim yok</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map(item => (
            <FeedbackCard
              key={item.id}
              item={item}
              isAdmin={isAdmin}
              onStatus={updateStatus}
              onNote={saveNote}
              onDelete={remove}
            />
          ))}
        </div>
      )}
    </div>
  );

  function FeedbackCard({ item, isAdmin, onStatus, onNote, onDelete }) {
    const [note, setNote] = useState(item.admin_note || '');
    const fmt = (s) => s ? new Date(s).toLocaleString('tr-TR') : '';
    const screenshotUrl = safeHttpUrl(item.screenshot_url);

    return (
      <Card className="border border-border/60 bg-card">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className={TYPE_COLOR[item.type] || TYPE_COLOR.diger}>{TYPE_LABEL[item.type] || 'Diğer'}</Badge>
              <Badge className={STATUS_COLOR[item.status] || STATUS_COLOR.acik}>{STATUS_LABEL[item.status] || 'Açık'}</Badge>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">{fmt(item.created_date)}</span>
          </div>

          {item.title && <h3 className="font-semibold text-foreground">{item.title}</h3>}
          <p className="text-sm text-foreground whitespace-pre-wrap">{item.description}</p>

          {screenshotUrl && (
            <a href={screenshotUrl} target="_blank" rel="noopener noreferrer" className="inline-block">
              <img src={screenshotUrl} alt="ekran görüntüsü" className="max-h-48 rounded-md border hover:opacity-90" />
            </a>
          )}

          <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 pt-1 border-t border-border/50">
            <span>{item.user_name || item.user_email}</span>
            {item.branch_name && <span>• {item.branch_name}</span>}
            {item.page_path && <span className="inline-flex items-center gap-1"><ExternalLink className="w-3 h-3" /> {item.page_path}</span>}
          </div>

          {isAdmin && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2">
                <Select value={item.status} onValueChange={(v) => onStatus(item.id, v)}>
                  <SelectTrigger className="h-8 text-xs flex-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="icon" className="h-8 w-8 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={() => onDelete(item.id)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Admin notu..." className="text-xs" />
              {note !== (item.admin_note || '') && (
                <Button size="sm" className="h-7 text-xs" onClick={() => onNote(item.id, note)}>Notu Kaydet</Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }
}