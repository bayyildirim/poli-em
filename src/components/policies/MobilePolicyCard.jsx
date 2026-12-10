import React from 'react';
import { FileText, Eye, RefreshCw, Trash2, CheckCircle, Clock, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getBranchColor } from '@/lib/branchColors';
import { folderMonth } from '@/lib/folderMonth';

const STATUS_CONFIG = {
  completed: { label: 'OK', icon: CheckCircle, color: 'text-green-700', bg: 'bg-green-100' },
  processing: { label: 'İşleniyor', icon: Loader2, color: 'text-blue-700', bg: 'bg-blue-100', spin: true },
  pending: { label: 'Bekliyor', icon: Clock, color: 'text-amber-700', bg: 'bg-amber-100' },
  pending_template: { label: 'Şablon', icon: Clock, color: 'text-orange-700', bg: 'bg-orange-100' },
  pending_type: { label: 'Tür Bek', icon: Clock, color: 'text-purple-700', bg: 'bg-purple-100' },
  pending_save: { label: 'Kaydedilecek', icon: Clock, color: 'text-teal-700', bg: 'bg-teal-100' },
  incomplete_data: { label: 'Veri Eksik', icon: AlertCircle, color: 'text-orange-700', bg: 'bg-orange-100' },
  duplicate: { label: 'Mükerrer', icon: AlertCircle, color: 'text-slate-700', bg: 'bg-slate-200' },
  failed: { label: 'Hatalı', icon: AlertCircle, color: 'text-red-700', bg: 'bg-red-100' },
};

const formatDateShort = (dateStr) => {
  if (!dateStr) return '—';
  const isoStr = String(dateStr).includes('Z') ? dateStr : dateStr + 'Z';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '—';
  const t = new Date(d.getTime() + 3 * 60 * 60 * 1000);
  return `${String(t.getUTCDate()).padStart(2, '0')}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${t.getUTCFullYear()}`;
};

const formatDateField = (val) => {
  if (!val) return null;
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    }
  }
  return String(val);
};

export default function MobilePolicyCard({
  record,
  isSelected,
  isSuspicious,
  onToggleSelect,
  onView,
  onRetry,
  onDelete,
  getPrimTRY,
  formatWholeNumber,
  user,
  processingIds,
  typeGroups,
  getPolicyTypeTextClass,
}) {
  const r = record;
  const status = STATUS_CONFIG[r.extraction_status] || STATUS_CONFIG.pending;
  const StatusIcon = status.icon;
  const data = r.extracted_data || {};

  const sigortali = data.adi_soyadi || data.sigortali_adi || data.ad_soyad || '';
  const policeNo = data.police_no || data.policeno || data.yenileme_no || '';
  const daskPoliceNo = data.dask_police_no || '';
  const plaka = data.plaka || data.arac_plaka || '';
  const tanzim = data.tanzim_tarihi || data.düzenleme_tarihi || data.duzenleme_tarihi || '';
  const baslangic = data.baslangic_tarihi || data.başlangıç_tarihi || data['başlangiç_tari̇hi̇_'] || '';
  const zeyilNo = data.zeyil_no;

  const primTRY = getPrimTRY(r);
  // Belgede prim tutarı yoksa (pirimsiz) 0 TL yazılır ve farklı renkle işaretlenir
  const primIsZero = primTRY === 0;
  const paraBirimi = String(data.para_birimi || 'TRY').trim().toUpperCase();
  const isDovizli = !['TRY', 'TL', 'TR'].includes(paraBirimi);

  const mainType = (Object.entries(typeGroups || {}).find(([, types]) => {
    const rName = String(r.policy_type_name || '').trim().toLocaleLowerCase('tr-TR');
    if (!rName) return false;
    return (types || []).some(t => {
      const tName = String(t || '').trim().toLocaleLowerCase('tr-TR');
      return tName && (tName === rName || rName.includes(tName) || tName.includes(rName));
    });
  })?.[0] || r.policy_type_name || '').toLocaleUpperCase('tr-TR');

  const folderName = r.folder_path ? folderMonth(r.folder_path, r.file_name) : '';

  const isProcessing = r.extraction_status === 'processing';
  const isPending = ['pending', 'pending_template', 'pending_type'].includes(r.extraction_status);

  const cardStateClass = isProcessing
    ? 'border-primary/50 bg-primary/5'
    : isPending
    ? 'border-border bg-muted/40'
    : isSelected
    ? 'border-primary ring-1 ring-primary bg-primary/5'
    : isSuspicious
    ? 'border-primary/40 bg-muted/40'
    : 'border-border';

  return (
    <div
      className={`mobile-policy-card rounded-lg border p-3 transition-colors ${cardStateClass}`}
    >
      {/* Header: checkbox + filename + status */}
      <div className="flex items-start gap-2 mb-2">
        <input
          type="checkbox"
          className="w-4 h-4 mt-0.5 cursor-pointer shrink-0 accent-primary"
          aria-label={`${r.file_name || 'Poliçe'} kaydını seç`}
          checked={isSelected}
          onChange={() => onToggleSelect(r.id)}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <button
              onClick={() => onView(r)}
              className="min-w-0 text-xs leading-relaxed font-semibold text-foreground line-clamp-2 break-words text-left hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              title={r.file_name}
            >
              {r.file_name || 'Adsız'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            {(() => {
              const bc = getBranchColor(r.branch_name);
              return (
                <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${bc.bg} ${bc.text}`}>
                  {r.branch_name || '—'}
                </span>
              );
            })()}
            <span>·</span>
            <span className="truncate">{r.company_name || '—'}</span>
            {folderName && (
              <>
                <span>·</span>
                <span className="truncate">{folderName}</span>
              </>
            )}
          </div>
        </div>
        <div className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${status.bg} ${status.color} shrink-0`}>
          <StatusIcon className={`w-3 h-3 ${status.spin ? 'animate-spin' : ''}`} />
          {status.label}
        </div>
      </div>

      {/* Main type + insured + plate */}
      <div className="flex items-center gap-2 flex-wrap mb-2">
        {mainType && mainType !== '-' && (
          <span className={`text-[11px] font-bold ${getPolicyTypeTextClass(r.policy_type_name)}`}>
            {mainType}
          </span>
        )}
        {r.document_type && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/40 text-foreground font-medium">
            {r.document_type}
          </span>
        )}
        {r.zeyil_type && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 font-medium">
            {r.zeyil_type === 'plus' ? 'Artı Primli' : r.zeyil_type === 'minus' ? 'Eksi Primli' : r.zeyil_type === 'zero' ? 'Pirimsiz' : r.zeyil_type}{zeyilNo ? ` #${zeyilNo}` : ''}
          </span>
        )}
      </div>

      {data.description && (
        <div className="text-[11px] font-medium text-muted-foreground line-clamp-2 mb-2">
          {data.description}
        </div>
      )}

      {/* Data grid */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px] leading-relaxed mb-2 [&>div]:min-w-0 [&>div]:break-words">
        {sigortali && (
          <div className="col-span-2">
            <span className="text-muted-foreground">Sigortalı: </span>
            <span className="text-foreground font-medium">{sigortali}</span>
          </div>
        )}
        {policeNo && (
          <div className="col-span-2">
            <span className="text-muted-foreground">Poliçe No: </span>
            <span className="text-foreground font-mono">{policeNo}</span>
          </div>
        )}
        {daskPoliceNo && daskPoliceNo !== policeNo && (
          <div className="col-span-2">
            <span className="text-muted-foreground">DASK Poliçe No: </span>
            <span className="text-emerald-700 font-mono">{daskPoliceNo}</span>
          </div>
        )}
        {plaka && (
          <div>
            <span className="text-muted-foreground">Plaka: </span>
            <span className="text-foreground font-bold tracking-wider">{String(plaka).replace(/[\s-]+/g, '').toUpperCase()}</span>
          </div>
        )}
        {tanzim && (
          <div>
            <span className="text-muted-foreground">Tanzim: </span>
            <span className="text-foreground">{formatDateField(tanzim)}</span>
          </div>
        )}
        {baslangic && (
          <div>
            <span className="text-muted-foreground">Başlangıç: </span>
            <span className="text-foreground">{formatDateField(baslangic)}</span>
          </div>
        )}
        <div>
          <span className="text-muted-foreground">Eklenme: </span>
          <span className="text-foreground">{formatDateShort(r.created_date)}</span>
        </div>
      </div>

      {/* Footer: premium + actions */}
      <div className="flex items-center justify-between pt-2 border-t border-border">
        <div className={`text-sm font-bold ${primIsZero ? 'text-amber-500 italic' : primTRY < 0 ? 'text-red-600' : isDovizli ? 'text-blue-600' : 'text-foreground'}`} title={primIsZero ? 'Belgede prim tutarı yok (pirimsiz)' : undefined}>
          {primIsZero ? '0 TL' : primTRY < 0 ? `−${formatWholeNumber(Math.abs(primTRY))} TL` : `${formatWholeNumber(primTRY)} TL`}
        </div>
        <div className="flex items-center gap-0.5">
          {isSuspicious && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold mr-1">Şüpheli</span>
          )}
          <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Poliçeyi görüntüle" onClick={() => onView(r)}>
            <Eye className="w-4 h-4" />
          </Button>
          {user?.role === 'admin' && (
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              aria-label="Poliçeyi yeniden işle"
              onClick={() => onRetry(r)}
              disabled={processingIds.has(r.id)}
            >
              <RefreshCw className={`w-4 h-4 ${processingIds.has(r.id) ? 'animate-spin' : ''}`} />
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive" aria-label="Poliçeyi sil" onClick={() => onDelete(r)}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}