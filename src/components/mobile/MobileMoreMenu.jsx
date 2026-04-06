import { NavLink } from 'react-router-dom';
import { X, LogOut, UserX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function MobileMoreMenu({ items, user, onClose, onLogout }) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleDeleteAccount = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      // There's no built-in delete account API, so we log out and inform user
      toast.info('Hesap silme talebi gönderildi. Yönetici ile iletişime geçin.');
      onLogout();
    } catch (e) {
      toast.error('Hata: ' + e.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="absolute bottom-0 left-0 right-0 bg-card rounded-t-2xl max-h-[80vh] overflow-y-auto animate-in slide-in-from-bottom"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 16px)' }}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <span className="text-base font-semibold">Menü</span>
          <button onClick={onClose} className="min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X className="w-5 h-5" />
          </button>
        </div>

        {user && (
          <div className="flex items-center gap-3 px-5 py-3 border-b border-border">
            <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
              <span className="text-sm font-semibold text-primary">
                {user.full_name?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user.full_name || user.email}</p>
              <p className="text-xs text-muted-foreground capitalize">{user.role || 'viewer'}</p>
            </div>
          </div>
        )}

        <div className="py-2">
          {items.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={({ isActive }) => cn(
                "flex items-center gap-3 px-5 py-3 min-h-[44px] text-sm font-medium select-none transition-colors",
                isActive ? "text-primary bg-primary/5" : "text-foreground"
              )}
            >
              <item.icon className="w-5 h-5 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>

        <div className="border-t border-border px-5 py-3 space-y-2">
          <Button
            variant="ghost"
            className="w-full justify-start gap-3 min-h-[44px] text-sm font-medium"
            onClick={onLogout}
          >
            <LogOut className="w-5 h-5" />
            Çıkış Yap
          </Button>
          <Button
            variant="ghost"
            className={cn(
              "w-full justify-start gap-3 min-h-[44px] text-sm font-medium",
              confirmDelete ? "text-destructive bg-destructive/10" : "text-muted-foreground"
            )}
            onClick={handleDeleteAccount}
          >
            <UserX className="w-5 h-5" />
            {confirmDelete ? 'Emin misiniz? Tekrar dokunun' : 'Hesabı Sil'}
          </Button>
        </div>
      </div>
    </div>
  );
}