import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Target, BarChart3, Grid3X3, Goal, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import MobileMoreMenu from './MobileMoreMenu';

const adminTabs = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/policies', label: 'Poliçeler', icon: FileText },
  { to: '/quota-tracking', label: 'Kota', icon: Target },
  { to: '/monthly-reports', label: 'Raporlar', icon: BarChart3 },
];

export default function BottomTabBar({ user, allNavItems, onLogout }) {
  const [showMore, setShowMore] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isAdmin = user?.role === 'admin';
  const primaryTabs = isAdmin ? adminTabs : [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/policies', label: 'Poliçeler', icon: FileText },
    { to: '/my-targets', label: 'Hedeflerim', icon: Goal },
    { to: '/quota-matrix', label: 'Kota', icon: Grid3X3 },
  ];
  const primaryPaths = primaryTabs.map(t => t.to);
  const moreItems = allNavItems.filter(item => !primaryPaths.includes(item.to));

  const handleTabClick = (e, tab) => {
    const isActive = location.pathname === tab.to;
    if (isActive) {
      e.preventDefault();
      // Scroll to top as a "reset" for the current tab
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const main = document.querySelector('main');
      if (main) main.scrollTo({ top: 0, behavior: 'smooth' });
      // Force re-navigate to reset any sub-state
      navigate(tab.to, { replace: true });
    }
  };

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex items-stretch justify-around h-[56px]">
          {primaryTabs.map(tab => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === '/'}
              onClick={(e) => handleTabClick(e, tab)}
              className={({ isActive }) => cn(
                "flex flex-col items-center justify-center flex-1 gap-0.5 min-h-[44px] select-none transition-colors",
                isActive ? "text-primary" : "text-muted-foreground"
              )}
            >
              <tab.icon className="w-5 h-5" />
              <span className="text-[11px] font-medium leading-none">{tab.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setShowMore(true)}
            className="flex flex-col items-center justify-center flex-1 gap-0.5 min-h-[44px] select-none text-muted-foreground"
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[11px] font-medium leading-none">Daha</span>
          </button>
        </div>
      </nav>

      {showMore && (
        <MobileMoreMenu
          items={moreItems}
          user={user}
          onClose={() => setShowMore(false)}
          onLogout={onLogout}
        />
      )}
    </>
  );
}