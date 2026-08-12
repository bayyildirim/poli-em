import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadAllPolicyRecords } from '@/lib/loadAllRecords';
import { loadQuotasFromDB } from '@/components/quota/CompanyTrafficQuota';
import {
  LayoutDashboard,
  FileText,
  Building2,
  ChevronRight,
  LogOut,
  Menu,
  X,
  GitBranch,
  ShieldCheck,
  FolderOpen,
  BarChart3,

  Tags,
  Settings2,
  History,
  Target,
  TrendingUp,
  Grid3X3,
  AlertTriangle,
  Shield,
  Wrench,
  Copy,
  Upload,
  Palette,
  Goal,
  MessageSquare
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import NotificationBell from '@/components/NotificationBell';
import BottomTabBar from '@/components/mobile/BottomTabBar';
import GlobalHeader from '@/components/mobile/GlobalHeader';
import FeedbackButton from '@/components/feedback/FeedbackButton';
import TargetReminderDialog from '@/components/targets/TargetReminderDialog';
import { usePolicyRecordsSync } from '@/hooks/usePolicyRecordsSync';
import { setLiveExchangeRates } from '@/lib/utils';

const navItems = [
  // Ana sayfalar
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'operator', 'user', 'viewer'] },
  { to: '/policies', label: 'Poliçeler', icon: FileText, roles: ['admin', 'operator', 'user', 'viewer'] },
  { to: '/my-targets', label: 'Hedeflerim', icon: Goal, roles: ['operator', 'user', 'viewer'] },
  { to: '/target-management', label: 'Destek Yönetimi', icon: Target, roles: ['admin'] },
  { to: '/duplicates', label: 'Mükerrer Kayıtlar', icon: Copy, roles: ['admin'] },

  // Tanımlamalar
  { to: '/branches', label: 'Şubeler', icon: GitBranch, roles: ['admin'] },
  { to: '/companies', label: 'Şirketler', icon: Building2, roles: ['admin'] },
  { to: '/main-categories', label: 'Ana Türler', icon: Settings2, roles: ['admin'] },
  { to: '/zeyil-definitions', label: 'Zeyil Tanımları', icon: Tags, roles: ['admin'] },

  // Kota & Trafik
  { to: '/quota-tracking', label: 'Şirket Kota', icon: Target, roles: ['admin'] },
  { to: '/quota-matrix', label: 'Kota Matrisi', icon: Grid3X3, roles: ['admin', 'user', 'operator', 'viewer'] },
  { to: '/quota-alerts', label: 'Kota Uyarıları', icon: AlertTriangle, roles: ['admin'] },
  { to: '/production-share', label: 'Trafik Payı', icon: TrendingUp, roles: ['admin', 'operator', 'user', 'viewer'] },

  // Raporlar & Geçmiş
  { to: '/monthly-reports', label: 'Aylık Branş Raporu', icon: BarChart3, roles: ['admin'] },
  { to: '/changelog', label: 'Değişiklikler', icon: History, roles: ['admin'] },

  // Sistem
  { to: '/watcher', label: 'Klasör İzleme', icon: FolderOpen, roles: ['admin'] },
  { to: '/users', label: 'Kullanıcılar', icon: ShieldCheck, roles: ['admin'] },
  { to: '/maintenance', label: 'Bakım', icon: Wrench, roles: ['admin'] },
  { to: '/theme-settings', label: 'Tema Ayarları', icon: Palette, roles: ['admin'] },
  { to: '/feedback', label: 'Geri Bildirimler', icon: MessageSquare, roles: ['admin'] },
];

export default function Layout() {
  const [user, setUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Uygulama genelinde gerçek zamanlı kayıt senkronizasyonu — tüm sayfalar otomatik güncellenir
  usePolicyRecordsSync();

  // Güncel döviz kurlarını bir kez çek — kuru olmayan döviz poliçeleri TL karşılığında bunu kullanır
  useEffect(() => {
    base44.functions.invoke('getExchangeRates', {})
      .then(res => { if (res?.data?.rates) setLiveExchangeRates(res.data.rates); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    base44.auth.me().then((u) => {
      setUser(u);
      // Tüm sayfaların paylaştığı temel verileri arka planda önceden yükle (prefetch)
      // Böylece kullanıcı hangi sayfaya geçerse geçsin veriler anında hazır olur
      if (u) {
        // Hafif tanımlama verilerini önce çek
        queryClient.prefetchQuery({ queryKey: ['branches'], queryFn: () => base44.entities.Branch.list() });
        queryClient.prefetchQuery({ queryKey: ['companies'], queryFn: () => base44.entities.Company.list() });
        queryClient.prefetchQuery({ queryKey: ['policyTypes'], queryFn: () => base44.entities.PolicyType.list() });
        queryClient.prefetchQuery({ queryKey: ['trafficQuotas'], queryFn: () => loadQuotasFromDB() });
        // Ağır kayıt verisini biraz geciktir — aynı anda istek yığılıp rate limit (429) yememesi için
        setTimeout(() => {
          queryClient.prefetchQuery({ queryKey: ['policyRecords'], queryFn: () => loadAllPolicyRecords() });
        }, 600);
      }
    }).catch(() => {});
  }, []);

  const handleLogout = () => {
    base44.auth.logout('/');
  };

  const allowedNav = user
    ? navItems.filter(item => item.roles.includes(user.role || 'viewer'))
    : [];

  return (
    <div className="flex h-screen bg-transparent overflow-hidden">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Desktop Sidebar — hidden on mobile */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-30 flex-col w-64 bg-sidebar transition-transform duration-300 lg:relative lg:translate-x-0 hidden md:flex",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-sidebar-border">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
            <FileText className="w-4 h-4 text-white" />
          </div>
          <span className="text-sidebar-foreground font-semibold text-lg tracking-tight">PoliçeVeri</span>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto lg:hidden text-sidebar-foreground hover:bg-sidebar-accent"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {allowedNav.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) => cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all group",
                isActive
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              {({ isActive }) => (
                <>
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {isActive && <ChevronRight className="w-3 h-3 opacity-60" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* User */}
        <div className="px-3 py-4 border-t border-sidebar-border">
          {user && (
            <div className="flex items-center gap-3 px-3 py-2 mb-2">
              <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                <span className="text-xs font-semibold text-primary">
                  {user.full_name?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-sidebar-accent-foreground truncate">{user.full_name || user.email}</p>
                <p className="text-xs text-sidebar-foreground/60 capitalize">{user.role || 'viewer'}</p>
              </div>
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            onClick={handleLogout}
          >
            <LogOut className="w-4 h-4" />
            Çıkış
          </Button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Global Header */}
        <GlobalHeader />

        {/* Desktop Top bar */}
        <header className="hidden md:flex items-center gap-3 px-4 py-3 bg-card/40 backdrop-blur-md border-b border-white/10 lg:justify-end relative z-30">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </Button>
          <span className="font-semibold text-foreground lg:hidden flex-1">PoliçeVeri</span>
          <NotificationBell />
        </header>

        <main className="flex-1 overflow-y-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          <div className="max-w-[2100px] mx-auto pb-[72px] md:pb-0">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <BottomTabBar user={user} allNavItems={allowedNav} onLogout={handleLogout} />

      {/* Global Geri Bildirim Butonu */}
      <FeedbackButton />

      {/* Şube hedef hatırlatıcısı — açılışta ve belli aralıklarla */}
      <TargetReminderDialog user={user} />
    </div>
  );
}