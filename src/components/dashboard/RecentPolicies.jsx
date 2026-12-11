import { useMemo } from 'react';
import { Loader2 } from 'lucide-react';

const EMPTY_IMAGE = 'https://media.base44.com/images/public/69c2ce2cf8e636f77b0b3d3d/87a08f3a3d9742524b752d78bb154914_generated_7652b819.jpg';

export default function RecentPolicies({ records = [], formatPrim, mask, loading, getPrimTRY, getDashboardTypeName }) {
  // En son eklenen 15 kaydı göster (Dashboard'tan gelen, kullanıcı şubesine göre filtrelenmiş kayıtlardan).
  const recentRecords = useMemo(() => {
    return records
      .filter(r => r.created_date)
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date))
      .slice(0, 15);
  }, [records]);

  // Klasör adını göster; POLİTASİS klasörleri için bir üst klasörü de (ay) ekle
  const getFolderDisplay = (r) => {
    if (!r.folder_path) return '';
    const segs = r.folder_path.split(/[/\\]/).filter(Boolean);
    const last = segs[segs.length - 1] || '';
    if (!last) return '';
    const isPolitasis = last.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase().includes('POLITASIS');
    let parent = segs.length >= 2 ? segs[segs.length - 2] : '';
    // POLİTASİS kayıtlarında üst klasör (ay) kaydedilmemişse dosya adındaki NNN-GG-AA deseninden türet
    if (isPolitasis && !parent) {
      const MONTHS = ['', 'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
      const m = String(r.file_name || '').match(/^\d+[-.]\d{1,2}[-.](\d{1,2})/);
      if (m) { const mo = parseInt(m[1], 10); if (mo >= 1 && mo <= 12) parent = MONTHS[mo]; }
    }
    const display = isPolitasis && parent ? `${parent}/${last}` : last;
    return display.toLocaleUpperCase('tr-TR');
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const isoStr = String(dateStr).includes('Z') ? dateStr : dateStr + 'Z';
    const date = new Date(isoStr);
    if (isNaN(date.getTime())) return '-';

    const istanbulTime = new Date(date.getTime() + 3 * 60 * 60 * 1000);
    const day = String(istanbulTime.getUTCDate()).padStart(2, '0');
    const month = String(istanbulTime.getUTCMonth() + 1).padStart(2, '0');
    const year = istanbulTime.getUTCFullYear();
    const hour = String(istanbulTime.getUTCHours()).padStart(2, '0');

    return `${day}-${month}-${year} ${hour}:00`;
  };

  const statusConfig = {
    completed: { label: 'Ok', className: 'sv-ok' },
    processing: { label: 'İşleniyor', className: 'sv-tag sv-t2' },
    pending: { label: 'Bekliyor', className: 'sv-tag sv-t1' },
    pending_template: { label: 'Bek', className: 'sv-tag sv-t1' },
    failed: { label: 'Hatalı', className: 'sv-tag sv-bad' },
  };

  const zeyilTypeLabel = (r) => {
    if (r.zeyil_type === 'plus') return 'Artı Primli';
    if (r.zeyil_type === 'minus') return 'Eksi Primli';
    if (r.zeyil_type === 'zero') return 'Pirimsiz';
    return r.zeyil_type || '—';
  };

  return (
    <div className="sv-card sv-a sv-d4">
      <h2>Yeni Eklenen Poliçeler ({recentRecords.length})</h2>

      {loading ? (
        <div className="sv-empty">
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} />
          Kayıtlar yükleniyor...
        </div>
      ) : recentRecords.length === 0 ? (
        <div className="sv-empty">
          <img src={EMPTY_IMAGE} alt="" />
          Henüz poliçe yok
        </div>
      ) : (
        <div className="sv-strip">
          {recentRecords.map(r => {
            const status = statusConfig[r.extraction_status] || statusConfig.pending;
            const prim = r.extraction_status === 'completed' ? getPrimTRY(r) : 0;
            const docType = r.document_type || r.extracted_data?.police_zeyil_adi || '—';
            return (
              <div key={r.id} className="sv-pc">
                <div className="sv-fn">{r.file_name || 'Adsız'}</div>
                <div className="sv-meta">
                  <span>Klasör</span><span>{getFolderDisplay(r) || '—'}</span>
                  <span>Şube</span><span>{r.branch_name || '—'}</span>
                  <span>Şirket</span><span>{r.company_name || '—'}</span>
                  <span>Tür</span><span>{((getDashboardTypeName ? getDashboardTypeName(r.policy_type_name, r) : null) || r.policy_type_name || '—').toLocaleUpperCase('tr-TR')}</span>
                  <span>Poliçe/Zeyil</span>
                  <span><i className={`sv-tag ${r.document_type === 'Zeyil' ? 'sv-t2' : 'sv-t1'}`} style={{ fontStyle: 'normal' }}>{docType}</i></span>
                  <span>Zeyil Türü</span><span>{zeyilTypeLabel(r)}</span>
                  <span>Prim</span><span>{mask(formatPrim(prim))}</span>
                  <span>Durum</span>
                  <span><i className={status.className} style={{ fontStyle: 'normal' }}>{status.label}</i></span>
                  <span>Eklenme</span><span>{formatDate(r.created_date)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}