import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Copy, ArrowRight, Eye } from 'lucide-react';
import { toast } from 'sonner';

const ORIGINAL_ID_RE = /Mükerrer Kayıt:\s*([a-zA-Z0-9_-]+)/;

export default function DuplicateRecordsPanel({ records, allRecords = [], onViewOriginal, onViewDuplicate }) {
  const onViewDup = onViewDuplicate || onViewOriginal;
  if (!records || records.length === 0) return null;

  const recordMap = new Map((allRecords || []).map(r => [r.id, r]));

  const buildFullPath = (r) => {
    if (r.folder_path) {
      return `${r.folder_path.replace(/[/\\]+$/, '')}\\${r.file_name || ''}`;
    }
    return r.file_name || '';
  };

  const getOriginalId = (r) => {
    const match = String(r.extraction_error || '').match(ORIGINAL_ID_RE);
    return match ? match[1] : null;
  };

  return (
    <Card className="border border-slate-300 bg-slate-100/50 shadow-sm">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Mükerrer Dosya Yolları ({records.length})</h2>
            <p className="text-xs text-slate-600 mt-1">Her satırda solda <strong>mükerrer dosya</strong>, sağda <strong>hangi orijinal poliçeyle</strong> eşleştiği gösterilir.</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
            onClick={() => {
              const text = records.map(r => {
                const original = recordMap.get(getOriginalId(r));
                const originalPath = original ? buildFullPath(original) : '(orijinal bulunamadı)';
                return `${r.branch_name || 'Yok'} | MÜKERRER: ${buildFullPath(r)}\n  → ORİJİNAL: ${originalPath}`;
              }).join('\n\n');
              navigator.clipboard.writeText(text);
              toast.success('Dosya yolları panoya kopyalandı');
            }}
          >
            <Copy className="w-4 h-4 mr-2" />
            Tümünü Kopyala
          </Button>
        </div>
        <div className="max-h-[28rem] overflow-y-auto bg-white border border-slate-200 rounded-md divide-y divide-slate-100">
          {records.map(r => {
            const fullPath = buildFullPath(r);
            const originalId = getOriginalId(r);
            const original = originalId ? recordMap.get(originalId) : null;
            const originalPath = original ? buildFullPath(original) : null;
            const policeNo = r.extracted_data?.police_no || r.extracted_data?.policeno || r.extracted_data?.yenileme_no || '';
            const sigortali = r.extracted_data?.adi_soyadi || r.extracted_data?.sigortali_adi || r.extracted_data?.ad_soyad || '';

            return (
              <div key={r.id} className="px-3 py-2.5 text-[11px] hover:bg-slate-50">
                {/* Üst bilgi: poliçe no + sigortalı */}
                {(policeNo || sigortali) && (
                  <div className="mb-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
                    {policeNo && <span>Poliçe No: <span className="font-semibold text-slate-700">{policeNo}</span></span>}
                    {sigortali && <span>Sigortalı: <span className="font-semibold text-slate-700">{sigortali}</span></span>}
                  </div>
                )}
                {/* Mükerrer dosya satırı */}
                <div className="flex items-start gap-2">
                  <span className="font-semibold text-red-600 shrink-0 min-w-[90px] text-[10px] uppercase tracking-wide">Mükerrer</span>
                  <span className="font-semibold text-slate-700 shrink-0 min-w-[90px]">{r.branch_name || '—'}</span>
                  <span className="text-slate-700 break-all flex-1 font-mono">{fullPath}</span>
                  {onViewDup && (
                    <button
                      type="button"
                      onClick={() => onViewDup(r)}
                      className="text-slate-400 hover:text-blue-600 shrink-0"
                      title="Mükerrer kaydı aç"
                    >
                      <Eye className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(fullPath);
                      toast.success('Yol kopyalandı');
                    }}
                    className="text-slate-400 hover:text-slate-700 shrink-0"
                    title="Bu yolu kopyala"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
                {/* Orijinal dosya satırı */}
                <div className="flex items-start gap-2 mt-1">
                  <span className="font-semibold text-green-700 shrink-0 min-w-[90px] text-[10px] uppercase tracking-wide flex items-center gap-1">
                    <ArrowRight className="w-3 h-3" /> Orijinal
                  </span>
                  {original ? (
                    <>
                      <span className="font-semibold text-slate-700 shrink-0 min-w-[90px]">{original.branch_name || '—'}</span>
                      <span className="text-slate-600 break-all flex-1 font-mono">{originalPath}</span>
                      {onViewOriginal && (
                        <button
                          type="button"
                          onClick={() => onViewOriginal(original)}
                          className="text-slate-400 hover:text-blue-600 shrink-0"
                          title="Orijinal kaydı aç"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(originalPath);
                          toast.success('Yol kopyalandı');
                        }}
                        className="text-slate-400 hover:text-slate-700 shrink-0"
                        title="Bu yolu kopyala"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-400 italic flex-1">
                      {originalId ? `Orijinal kayıt bulunamadı (ID: ${originalId})` : 'Eşleşen orijinal kayıt bilgisi yok'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}