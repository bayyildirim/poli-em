import { useNavigate, useLocation } from 'react-router-dom';
import { ChevronLeft, FileText } from 'lucide-react';
import NotificationBell from '@/components/NotificationBell';

const ROOT_PATHS = ['/', '/policies', '/quota-tracking', '/monthly-reports', '/my-targets', '/quota-matrix'];

const PAGE_TITLES = {
  '/': 'Dashboard',
  '/policies': 'Poliçeler',
  '/my-targets': 'Hedeflerim',
  '/target-management': 'Destek Yönetimi',
  '/duplicates': 'Mükerrer Kayıtlar',
  '/branches': 'Şubeler',
  '/companies': 'Şirketler',
  '/main-categories': 'Ana Türler',
  '/zeyil-definitions': 'Zeyil Tanımları',
  '/users': 'Kullanıcılar',
  '/quota-tracking': 'Şirket Kota',
  '/quota-alerts': 'Kota Uyarıları',
  '/production-share': 'Trafik Payı',
  '/quota-matrix': 'Kota Matrisi',
  '/monthly-reports': 'Aylık Branş Raporu',
  '/changelog': 'Değişiklikler',
  '/watcher': 'Klasör İzleme',
  '/maintenance': 'Bakım',
  '/theme-settings': 'Tema Ayarları',
  '/feedback': 'Geri Bildirimler',
  '/extraction-patterns': 'Çıkarım Kalıpları',
  '/finance': 'Finans',
  '/commission-reconciliation': 'Komisyon Mutabakatı',
  '/reconciliation-belge': 'Şirket Komisyon Belgeleri',
  '/reconciliation-program': 'Program Üretim & Komisyonu',
  '/reconciliation-banka': 'Banka Hesap Hareketleri',
};

export default function GlobalHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const isRoot = ROOT_PATHS.includes(location.pathname);
  const title = PAGE_TITLES[location.pathname] || 'PoliçeVeri';

  return (
    <header
      className="flex items-center gap-2 px-4 bg-card border-b border-border md:hidden select-none"
      style={{
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)',
        paddingBottom: '8px',
        minHeight: '52px',
      }}
    >
      {isRoot ? (
        <>
          <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center shrink-0">
            <FileText className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-semibold text-[15px] text-foreground flex-1">PoliçeVeri</span>
        </>
      ) : (
        <>
          <button
            onClick={() => navigate(-1)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center -ml-2"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <span className="font-semibold text-[15px] text-foreground flex-1">{title}</span>
        </>
      )}
      <NotificationBell />
    </header>
  );
}