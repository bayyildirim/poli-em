import { NavLink } from 'react-router-dom';
import { LayoutDashboard, FileText, Target, BarChart3, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import MobileMoreMenu from './MobileMoreMenu';

const primaryTabs = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/policies', label: 'Poliçeler', icon: FileText },
  { to: '/quota-tracking', label: 'Kota', icon: Target },
  { to: '/reports', label: 'Raporlar', icon: BarChart3 },
];

export default function BottomTabBar({ user, allNavItems, onLogout }) {
  const [showMore, setShowMore] = useState(false);

  const primaryPaths = primaryTabs.map(t => t.to);
  const moreItems = allNavItems.filter(item => !primaryPaths.includes(item.to));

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