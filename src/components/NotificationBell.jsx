import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Bell } from 'lucide-react';

const MAX_NOTIFICATIONS = 30;

export default function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const ref = useRef(null);

  const playSound = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const playTone = (freq, startTime, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.4, startTime + 0.05);
        gain.gain.setValueAtTime(0.4, startTime + duration - 0.1);
        gain.gain.linearRampToValueAtTime(0, startTime + duration);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };
      playTone(880, ctx.currentTime, 0.5);
      playTone(1100, ctx.currentTime + 0.55, 0.5);
      playTone(1320, ctx.currentTime + 1.1, 0.7);
    } catch {}
  };

  // Real-time subscription - yeni poliçe oluştuğunda bildirim ekle
  useEffect(() => {
    const unsubscribe = base44.entities.PolicyRecord.subscribe((event) => {
      if (event.type === 'create') {
        const record = event.data;
        const notif = {
          id: event.id,
          title: 'Yeni Poliçe Yüklendi',
          description: `${record.branch_name || 'Bilinmeyen Şube'} · ${record.company_name || ''} · ${record.file_name || ''}`,
          time: new Date(),
          read: false,
        };
        setNotifications(prev => [notif, ...prev].slice(0, MAX_NOTIFICATIONS));
        setUnreadCount(c => c + 1);
        playSound();
      }
    });
    return unsubscribe;
  }, []);

  // Dışarı tıklayınca kapat
  useEffect(() => {
    const handleClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleOpen = () => {
    setOpen(o => !o);
    if (!open) {
      setUnreadCount(0);
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    }
  };

  const formatTime = (date) => {
    const diffMin = Math.floor((new Date() - date) / 60000);
    if (diffMin < 1) return 'Az önce';
    if (diffMin < 60) return `${diffMin} dk önce`;
    return `${Math.floor(diffMin / 60)} saat önce`;
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleOpen}
        className="relative flex items-center justify-center w-9 h-9 rounded-lg hover:bg-muted transition-colors"
      >
        <Bell className="w-5 h-5 text-foreground" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 w-80 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <span className="font-semibold text-sm">Bildirimler</span>
            {notifications.length > 0 && (
              <button
                className="text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setNotifications([])}
              >
                Temizle
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-border/50">
            {notifications.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">Henüz bildirim yok</div>
            ) : (
              notifications.map(n => (
                <div key={n.id} className={`px-4 py-3 ${n.read ? '' : 'bg-primary/5'}`}>
                  <p className="text-sm font-medium">{n.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{n.description}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">{formatTime(n.time)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}