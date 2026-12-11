import { Loader2 } from 'lucide-react';

export default function DashboardHeroStats({ loading, mask, formatPrim, totalPremium, normalCount, duplicateCount, totalCount, completedCount, pendingCount, failedCount }) {
  return (
    <div className="sv-kp sv-a sv-d1">
      <div className="sv-mini">
        <div className="sv-lbl">Toplam Poliçe</div>
        <div className="sv-num">
          {loading ? <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /> : mask(normalCount.toLocaleString('tr-TR'))}
        </div>
        {!loading && (
          <div className="sv-lbl" style={{ marginTop: 8 }}>
            Normal: {mask(normalCount.toLocaleString('tr-TR'))} • Mükerrer: {mask(duplicateCount.toLocaleString('tr-TR'))}
            <br />
            Toplam: {mask(totalCount.toLocaleString('tr-TR'))}
          </div>
        )}
      </div>

      <div className="sv-mini">
        <div className="sv-lbl">Tamamlanan</div>
        <div className="sv-num" style={{ color: '#1f8f55' }}>
          {loading ? <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /> : mask(completedCount.toLocaleString('tr-TR'))}
        </div>
      </div>

      <div className="sv-mini">
        <div className="sv-lbl">Bekleyen</div>
        <div className="sv-num" style={{ color: '#F2A65A' }}>
          {loading ? <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /> : mask(pendingCount.toLocaleString('tr-TR'))}
        </div>
      </div>

      <div className="sv-mini">
        <div className="sv-lbl">Hatalı</div>
        <div className="sv-num" style={{ color: '#e4503c' }}>
          {loading ? <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /> : mask(failedCount.toLocaleString('tr-TR'))}
        </div>
      </div>

      <div className="sv-mini">
        <div className="sv-lbl">Toplam Prim</div>
        <div className="sv-num">
          {loading ? <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59' }} /> : mask(formatPrim(totalPremium))}
        </div>
      </div>
    </div>
  );
}