import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, FileWarning, Loader2, Search, FolderOpen, FileText, Copy, AlertOctagon } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';

const STATUS_BADGE = {
  completed: { label: 'Tamamlandı', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  processing: { label: 'İşleniyor', cls: 'bg-blue-100 text-blue-700 border-blue-200' },
  pending: { label: 'Bekliyor', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
  failed: { label: 'Hata', cls: 'bg-red-100 text-red-700 border-red-200' },
  pending_template: { label: 'Şablon Yok', cls: 'bg-purple-100 text-purple-700 border-purple-200' },
  pending_type: { label: 'Tür Yok', cls: 'bg-purple-100 text-purple-700 border-purple-200' },
};

function FileRow({ f, isNewest }) {
  const status = STATUS_BADGE[f.extraction_status] || { label: f.extraction_status, cls: 'bg-muted text-muted-foreground' };
  return (
    <div className={`flex items-start gap-2 p-2 rounded border ${isNewest ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200 bg-slate-50/40'}`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-xs font-medium text-foreground truncate">📄 {f.file_name}</span>
          {isNewest && (
            <Badge className="bg-blue-100 text-blue-700 border-blue-200 text-[9px] px-1.5 py-0 h-4">EN YENİ</Badge>
          )}
          <Badge variant="outline" className={`${status.cls} text-[9px] px-1.5 py-0 h-4`}>{status.label}</Badge>
        </div>
        <div className="flex items-center gap-2 mt-1 text-[10px] text-muted-foreground flex-wrap">
          <span className="flex items-center gap-1">
            <FolderOpen className="w-3 h-3" />
            {f.branch_name} {f.folder_path ? `/ ${f.folder_path}` : ''}
          </span>
          <span>•</span>
          <span>{format(new Date(f.created_date), 'dd.MM.yyyy HH:mm')}</span>
        </div>
      </div>
    </div>
  );
}

export default function DiskDuplicatesPanel() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);

  const scan = async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke('findDiskDuplicatesByPolicyNo', {});
      setData(res.data);
      const recCount = res.data?.duplicate_record_count || 0;
      const nameCount = res.data?.same_filename_count || 0;
      if (recCount === 0 && nameCount === 0) {
        toast.success('Hiç duplikat bulunamadı ✓');
      } else {
        toast.warning(`${recCount} çift kayıt, ${nameCount} aynı isimli dosya grubu bulundu`);
      }
    } catch (e) {
      toast.error('Tarama başarısız: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-0 shadow-sm bg-gradient-to-r from-amber-50 to-amber-100/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <FileWarning className="w-5 h-5 text-amber-600" />
            Duplikat Kontrolü
          </CardTitle>
          <Button onClick={scan} disabled={loading} size="sm" className="gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {loading ? 'Taranıyor...' : 'Duplikatları Tara'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          İki tür duplikat aranır: <strong>(1) Çift kayıt</strong> — aynı şirket + poliçe no + zeyil no ile birden çok kayıt.
          <strong> (2) Aynı dosya ismi</strong> — aynı isim farklı kayıtlarda görünüyor (sistem sorunu).
        </p>
      </CardHeader>

      {data && (
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="gap-1">
              <FileText className="w-3 h-3" />
              {data.total_records} kayıt tarandı
            </Badge>
            {data.duplicate_record_count > 0 && (
              <Badge variant="destructive" className="gap-1">
                <Copy className="w-3 h-3" />
                {data.duplicate_record_count} çift kayıt grubu
              </Badge>
            )}
            {data.same_filename_count > 0 && (
              <Badge className="bg-orange-100 text-orange-700 border-orange-200 gap-1">
                <AlertOctagon className="w-3 h-3" />
                {data.same_filename_count} aynı isimli grup
              </Badge>
            )}
          </div>

          {data.duplicate_record_count === 0 && data.same_filename_count === 0 ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-center">
              <p className="text-sm text-emerald-700 font-medium">✓ Hiç duplikat bulunamadı.</p>
            </div>
          ) : (
            <Tabs defaultValue="records" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="records" className="gap-2">
                  <Copy className="w-4 h-4" />
                  Çift Kayıt ({data.duplicate_record_count})
                </TabsTrigger>
                <TabsTrigger value="filenames" className="gap-2">
                  <AlertOctagon className="w-4 h-4" />
                  Aynı Dosya İsmi ({data.same_filename_count})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="records" className="space-y-2 mt-3">
                <p className="text-xs text-muted-foreground">
                  Aynı şirket + poliçe no + zeyil no'ya sahip birden çok kayıt — büyük olasılıkla gerçek çift kayıt.
                </p>
                <div className="bg-white rounded-lg border border-amber-200 max-h-[600px] overflow-y-auto">
                  {data.duplicate_records.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground text-center">Çift kayıt bulunamadı ✓</p>
                  ) : (
                    data.duplicate_records.map((group, idx) => (
                      <div key={`rec-${idx}`} className="border-b border-amber-100 last:border-0 p-3 hover:bg-amber-50/40">
                        <div className="flex items-start justify-between flex-wrap gap-2 mb-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">{group.sigortali || '(isim yok)'}</p>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              <Badge variant="secondary" className="text-[10px] font-mono">Poliçe: {group.police_no}</Badge>
                              {group.zeyil_no && group.zeyil_no !== '0' && (
                                <Badge variant="secondary" className="text-[10px] font-mono">Zeyil: {group.zeyil_no}</Badge>
                              )}
                              <span className="text-[11px] text-muted-foreground">{group.company_name}</span>
                            </div>
                          </div>
                          <Badge variant="destructive" className="text-[10px]">{group.files.length} kopya</Badge>
                        </div>
                        <div className="space-y-1.5 ml-2">
                          {group.files.map((f, fIdx) => <FileRow key={f.id} f={f} isNewest={fIdx === 0} />)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
                  <p className="font-medium mb-1">⚠️ Çözüm:</p>
                  <p>Her gruptaki <strong>EN YENİ</strong> kaydı bırakın, eski kopyaları veritabanından silebilirsiniz.</p>
                </div>
              </TabsContent>

              <TabsContent value="filenames" className="space-y-2 mt-3">
                <p className="text-xs text-muted-foreground">
                  Aynı dosya ismi birden çok kayıtta görünüyor — bu bir sistem sorununa işaret eder (watcher hatalı yükleme yapmış olabilir).
                </p>
                <div className="bg-white rounded-lg border border-orange-200 max-h-[600px] overflow-y-auto">
                  {data.same_filename_groups.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground text-center">Aynı isimli dosya bulunamadı ✓</p>
                  ) : (
                    data.same_filename_groups.map((group, idx) => (
                      <div key={`fn-${idx}`} className="border-b border-orange-100 last:border-0 p-3 hover:bg-orange-50/40">
                        <div className="flex items-start justify-between flex-wrap gap-2 mb-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground font-mono">📄 {group.file_name}</p>
                            <p className="text-[11px] text-muted-foreground mt-1">
                              {group.sigortali || '(isim yok)'} • {group.company_name}
                            </p>
                          </div>
                          <Badge className="bg-orange-100 text-orange-700 border-orange-200 text-[10px]">
                            {group.files.length} kayıt
                          </Badge>
                        </div>
                        <div className="space-y-1.5 ml-2">
                          {group.files.map((f, fIdx) => <FileRow key={f.id} f={f} isNewest={fIdx === 0} />)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-xs text-orange-800">
                  <p className="font-medium mb-1">⚠️ Dikkat:</p>
                  <p>Aynı dosya isminin birden çok kayıtta olması <strong>sistem sorunudur</strong>. Bu kayıtların extracted_data'larını kontrol edin — büyük olasılıkla aynı dosya farklı zamanlarda iki kez yüklenmiş.</p>
                </div>
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      )}
    </Card>
  );
}