import { FileText, Eye, RefreshCw, Trash2 } from 'lucide-react';
import { getBranchColor } from '@/lib/branchColors';

// Tek bir poliçe kaydını ÇİFT SIRALI (iki <tr>) olarak gösterir.
// Her hücre: üstte birincil, altta ikincil bilgi.
//  - Dosya (üst) / Şube (alt)
//  - Şirket (üst) / Ana Tür (alt)
//  - Poliçe No (üst) / Sigortalı (alt)
//  - Tarihler (üst) / Plaka + Açıklama (alt)
//  - Durum (üst) / Brüt Prim (alt)
export default function PolicyDualRow({
  record: r,
  rowNumber,
  status,
  isSelected,
  isSuspicious,
  onToggleSelect,
  onView,
  onRetry,
  onDelete,
  user,
  uploaderName,
  processingIds,
  typeGroups,
  getPrimTRY,
  formatWholeNumber,
  formatDateTR,
  getPolicyTypeTextClass,
}) {
  const StatusIcon = status.icon;
  const ed = r.extracted_data || {};

  const fileName = (r.file_name || 'ADSIZ').toLocaleUpperCase('tr-TR');

  const typeLabel = (Object.entries(typeGroups || {}).find(([, types]) => {
    const rName = String(r.policy_type_name || '').trim().toLocaleLowerCase('tr-TR');
    if (!rName) return false;
    return types.some(t => {
      const tName = String(t || '').trim().toLocaleLowerCase('tr-TR');
      if (!tName) return false;
      return tName === rName || rName.includes(tName) || tName.includes(rName);
    });
  })?.[0] || r.policy_type_name || '-').toLocaleUpperCase('tr-TR');

  const autoFilled = Array.isArray(ed._auto_filled) ? ed._auto_filled : [];
  const sigortaliAuto = autoFilled.includes('adi_soyadi');
  const zeyilNoAuto = autoFilled.includes('zeyil_no');
  const primAuto = autoFilled.includes('brüt_prim');
  const plakaAuto = autoFilled.includes('plaka');
  const sigortali = String(ed.sigortali_adi || ed.adi_soyadi || ed.ad_soyad || '—').toLocaleUpperCase('tr-TR');
  const policeNo = String(ed.police_no || ed.policeno || ed.yenileme_no || '—').toLocaleUpperCase('tr-TR');
  const daskPoliceNo = String(ed.dask_police_no || '').toLocaleUpperCase('tr-TR');
  const zeyilNo = ed.zeyil_no ?? '';
  const plaka = (ed.plaka || ed.arac_plaka) ? String(ed.plaka || ed.arac_plaka).replace(/[\s-]+/g, '').toUpperCase() : '';
  const description = String(ed.description || '').toLocaleUpperCase('tr-TR');

  const tanzimStr = ed.tanzim_tarihi || ed.düzenleme_tarihi || ed.duzenleme_tarihi || '';
  const baslangicStr = ed.baslangic_tarihi || ed.başlangıç_tarihi || ed.baslangıc_tarihi || '';

  const fmtData = (s) => {
    if (!s) return '—';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return s;
  };

  const primTRY = getPrimTRY(r);
  const paraBirimi = String(ed.para_birimi || 'TRY').trim().toUpperCase();
  const isDovizli = !['TRY', 'TL', 'TR'].includes(paraBirimi);
  // Prim PDF'ten çıkarılamadıysa / pirimsizse 0 TL yazılır ve farklı renkle gösterilir;
  // böylece bunun "belgede prim tutarı yok" anlamına geldiği anlaşılır.
  const primIsZero = primTRY === 0;
  const primDisplay = primIsZero
    ? '0 TL'
    : (primTRY < 0 ? `−${formatWholeNumber(Math.abs(primTRY))} TL` : `${formatWholeNumber(primTRY)} TL`);

  const zebraBg = (parseInt(String(rowNumber).replace(/\D/g, ''), 10) % 2 === 0) ? 'bg-foreground/[0.02]' : 'bg-transparent';
  const isProcessing = r.extraction_status === 'processing';
  const isIncompleteData = r.extraction_status === 'incomplete_data';
  const isPending = ['pending', 'pending_template', 'pending_type', 'pending_save'].includes(r.extraction_status);
  const rowBg = isProcessing
    ? 'bg-blue-500/20 border-l-4 border-l-blue-400 animate-pulse'
    : isPending
    ? 'bg-amber-500/15 border-l-4 border-l-amber-400'
    : isSelected ? 'bg-blue-500/20' : isSuspicious ? 'bg-amber-500/10' : zebraBg;
  const docBadge = r.document_type === 'Zeyil'
    ? 'text-purple-500 dark:text-purple-400'
    : 'text-emerald-600 dark:text-emerald-400';
  const zeyilTextColor = r.zeyil_type === 'plus' ? 'text-emerald-600 dark:text-emerald-400' : r.zeyil_type === 'minus' ? 'text-red-500 dark:text-red-400' : 'text-amber-600 dark:text-amber-400';
  const zeyilLabel = r.zeyil_type === 'plus' ? 'Artı Primli' : r.zeyil_type === 'minus' ? 'Eksi Primli' : r.zeyil_type === 'zero' ? 'Pirimsiz' : '';

  return (
    <tr className={`border-t-2 border-slate-300 dark:border-white/10 hover:bg-muted/40 dark:hover:bg-white/5 transition-colors ${rowBg} text-[11px] md:text-xs lg:text-[13px] uppercase`}>
      {/* Seçim */}
      <td className="py-1.5 px-1 md:px-2 text-center border-r border-white/5">
        <input
          type="checkbox"
          className="w-4 h-4 cursor-pointer"
          checked={isSelected}
          onChange={() => onToggleSelect(r.id)}
        />
      </td>

      {/* Sıra No */}
      <td className="py-1.5 px-1 md:px-2 text-center border-r border-white/5 text-muted-foreground font-normal tabular-nums">
        {rowNumber}
      </td>

      {/* Dosya (üst) / Şube (alt) */}
      <td className="py-1.5 px-2 md:px-3 max-w-[200px]">
        <div className="flex flex-col justify-center divide-y divide-white/10">
          <div className="text-foreground font-normal truncate pb-0.5" title={r.file_name}>{fileName}</div>
          <div className="flex items-center gap-1.5 pt-0.5 min-w-0">
            {(() => {
              const bc = getBranchColor(r.branch_name);
              return (
                <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] md:text-[11px] font-semibold shrink-0 ${bc.bg} ${bc.text}`}>
                  {(r.branch_name || '-').toLocaleUpperCase('tr-TR')}
                </span>
              );
            })()}
            {r.folder_path && (() => {
              const segs = r.folder_path.split(/[/\\]/).filter(Boolean);
              const last = segs[segs.length - 1] || '';
              const isPolitasis = last.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase().includes('POLITASIS');
              let parent = segs.length >= 2 ? segs[segs.length - 2] : '';
              // POLİTASİS kayıtlarında üst klasör (ay) kaydedilmemiş; dosya adındaki NNN-GG-AA deseninden ayı türet
              if (isPolitasis && !parent) {
                const MONTHS = ['', 'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
                const m = String(r.file_name || '').match(/^\d+[-.]\d{1,2}[-.](\d{1,2})/);
                if (m) { const mo = parseInt(m[1], 10); if (mo >= 1 && mo <= 12) parent = MONTHS[mo]; }
              }
              const display = isPolitasis && parent ? `${parent}/${last}` : last;
              return (
                <span className="text-[10px] md:text-[11px] text-primary/70 font-medium truncate" title={r.folder_path}>
                  · {display.toLocaleUpperCase('tr-TR')}
                </span>
              );
            })()}
            {uploaderName && (
              <span className="text-[10px] md:text-[11px] text-slate-500 font-medium truncate" title={uploaderName}>
                · {String(uploaderName).toLocaleUpperCase('tr-TR')}
              </span>
            )}
          </div>
        </div>
      </td>

      {/* Klasör Yolu — POLİTASİS kayıtlarında üst klasör ile birlikte göster */}
      <td className="py-1.5 px-2 md:px-3 max-w-[180px]">
        {r.folder_path ? (() => {
          const segs = r.folder_path.split(/[/\\]/).filter(Boolean);
          const last = segs[segs.length - 1] || '';
          const isPolitasis = last.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase().includes('POLITASIS');
          let parent = segs.length >= 2 ? segs[segs.length - 2] : '';
          // POLİTASİS kayıtlarında üst klasör (ay) kaydedilmemiş; dosya adındaki NNN-GG-AA deseninden ayı türet
          if (isPolitasis && !parent) {
            const MONTHS = ['', 'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
            const m = String(r.file_name || '').match(/^\d+[-.]\d{1,2}[-.](\d{1,2})/);
            if (m) { const mo = parseInt(m[1], 10); if (mo >= 1 && mo <= 12) parent = MONTHS[mo]; }
          }
          const display = isPolitasis && parent ? `${parent}/${last}` : r.folder_path;
          return (
            <span className="text-[10px] md:text-[11px] text-muted-foreground font-mono break-all line-clamp-2" title={r.folder_path}>
              {display.toLocaleUpperCase('tr-TR')}
            </span>
          );
        })() : (
          <span className="text-muted-foreground italic text-[10px]">—</span>
        )}
      </td>

      {/* Sigortalı (üst) / Poliçe No (alt) */}
      <td className="py-1.5 px-2 md:px-3 max-w-[160px]">
        <div className="flex flex-col justify-center divide-y divide-white/10">
          <div className={`font-normal truncate pb-0.5 ${sigortaliAuto ? 'text-sky-500 italic' : 'text-foreground'}`} title={sigortaliAuto ? 'Sistem tarafından atandı' : sigortali}>{sigortali}</div>
          <div className="flex items-center gap-1 min-w-0 pt-0.5 flex-wrap">
            <span className="text-muted-foreground font-normal truncate" title={policeNo}>{policeNo}</span>
            {daskPoliceNo && daskPoliceNo !== '—' && daskPoliceNo !== policeNo && (
              <span className="text-emerald-600 dark:text-emerald-400 font-normal shrink-0" title="DASK Poliçe No">D:{daskPoliceNo}</span>
            )}
            {zeyilNo !== '' && zeyilNo != null && <span className={`font-normal shrink-0 ${zeyilNoAuto ? 'text-sky-500 italic' : 'text-muted-foreground'}`} title={zeyilNoAuto ? 'Sistem tarafından atandı' : undefined}>Z:{zeyilNo}</span>}
          </div>
        </div>
      </td>

      {/* Şirket (üst) / Ana Tür (alt) */}
      <td className="py-1.5 px-2 md:px-3">
        <div className="flex flex-col justify-center divide-y divide-white/10">
          <span className="text-foreground font-normal block pb-0.5">{(r.company_name || '-').toLocaleUpperCase('tr-TR')}</span>
          <span className="text-muted-foreground font-normal pt-0.5">{typeLabel}</span>
        </div>
      </td>

      {/* Belge Türü (üst) / Zeyil Türü (alt) */}
      <td className="py-1.5 px-2 md:px-3">
        <div className="flex flex-col justify-center divide-y divide-white/10">
          <div className={zeyilLabel ? 'pb-0.5' : ''}>
            <span className={`inline-block text-[11px] md:text-xs font-normal ${docBadge}`}>
              {(r.document_type || '—').toLocaleUpperCase('tr-TR')}
            </span>
          </div>
          {zeyilLabel && (
            <div className="pt-0.5">
              <span className={`inline-block text-[11px] md:text-xs font-normal ${zeyilTextColor}`}>
                {zeyilLabel.toLocaleUpperCase('tr-TR')}
              </span>
            </div>
          )}
        </div>
      </td>

      {/* Tanzim (üst) / Başlangıç (alt) */}
      <td className="py-1.5 px-2 md:px-3 text-foreground font-normal">
        <div className="flex flex-col justify-center divide-y divide-white/10">
          <div className="flex pb-0.5"><span className="w-14 shrink-0 text-muted-foreground">Tanzim:</span><span>{fmtData(tanzimStr)}</span></div>
          <div className="flex pt-0.5"><span className="w-14 shrink-0 text-muted-foreground">Başl.:</span><span>{fmtData(baslangicStr)}</span></div>
        </div>
      </td>

      {/* Plaka */}
      <td className="py-1.5 px-2 md:px-3 text-slate-700">
        {plaka ? <span className={`font-normal whitespace-nowrap ${plakaAuto ? 'text-sky-500 italic' : 'text-foreground'}`} title={plakaAuto ? 'Sistem tarafından atandı' : undefined}>{plaka}</span> : <span className="text-muted-foreground">—</span>}
      </td>

      {/* Açıklama */}
      <td className="py-1.5 px-2 md:px-3 max-w-[200px] align-middle">
        {description ? <span className="text-muted-foreground font-normal line-clamp-3 break-words" title={description}>{description}</span> : <span className="text-muted-foreground">—</span>}
      </td>

      {/* Brüt Prim */}
      <td className="py-1.5 px-2 md:px-3 text-right align-middle whitespace-nowrap">
        <div className="flex flex-col items-end leading-tight">
          <span className={`font-bold text-[12px] md:text-sm lg:text-base tabular-nums ${primAuto ? 'text-sky-500 italic' : primIsZero ? 'text-amber-500 italic' : primTRY < 0 ? 'text-red-500' : isDovizli ? 'text-blue-500' : 'text-foreground'}`} title={primAuto ? 'Sistem tarafından atandı' : primIsZero ? 'Belgede prim tutarı yok (pirimsiz)' : undefined}>
            {primDisplay}
          </span>
          {isDovizli && !primIsZero && <span className="text-[10px] md:text-xs text-muted-foreground font-bold">{paraBirimi}</span>}
        </div>
      </td>

      {/* Durum */}
      <td className="py-1.5 px-1 md:px-2 border-l border-white/5 align-middle">
        <div className="flex justify-center">
          <div className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] md:text-[10px] font-semibold tracking-wide ${status.bg} ${status.color}`}>
            <StatusIcon className={`w-3 h-3 ${status.spin ? 'animate-spin' : ''}`} />
            {status.label}
          </div>
        </div>
      </td>

      {/* İşlemler */}
      <td className="py-1.5 px-1 md:px-2 border-l border-white/5 align-middle">
        <div className="flex items-center justify-center gap-0.5">
          <button onClick={() => onView(r)} title="Detayları Gör" className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {user?.role === 'admin' && (
            <button onClick={() => onRetry(r)} disabled={processingIds.has(r.id)} title="Yeniden Çıkar" className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground disabled:opacity-50">
              <RefreshCw className={`w-3.5 h-3.5 ${processingIds.has(r.id) ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button onClick={() => onDelete(r)} title="Kaydı Sil" className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-red-50 text-red-500 hover:text-red-600">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
}