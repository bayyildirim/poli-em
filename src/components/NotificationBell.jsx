import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Bell, Settings, Play, VolumeX } from 'lucide-react';

const MUTE_UNTIL_KEY = 'notificationMuteUntil';

const MAX_NOTIFICATIONS = 30;
const SOUND_KEY = 'notificationSound';

const SOUND_OPTIONS = [
  { id: 'off', label: 'Sessiz' },
  { id: 'ding', label: 'Ding (Tek nota)' },
  { id: 'melody', label: 'Melodi (3 nota)' },
  { id: 'double', label: 'Çift Ding' },
  { id: 'rise', label: 'Yükselen' },
  { id: 'fall', label: 'Alçalan' },
  { id: 'beep', label: 'Elektronik Bip' },
  { id: 'chime', label: 'Çan (Chime)' },
  { id: 'pop', label: 'Pop' },
  { id: 'alert', label: 'Uyarı' },
];

const playSound = async (type) => {
  try {
    if (type === 'off') return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume();
    const tone = (freq, start, dur, vol = 0.4, wave = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.02);
      gain.gain.setValueAtTime(vol, start + dur - 0.08);
      gain.gain.linearRampToValueAtTime(0, start + dur);
      osc.start(start);
      osc.stop(start + dur);
    };
    const t = ctx.currentTime + (ctx.baseLatency || 0);
    if (type === 'ding') { tone(880, t, 0.6); }
    if (type === 'melody') { tone(880, t, 0.5); tone(1100, t + 0.55, 0.5); tone(1320, t + 1.1, 0.7); }
    if (type === 'double') { tone(1047, t, 0.3); tone(1047, t + 0.4, 0.3); }
    if (type === 'rise') { tone(440, t, 0.2); tone(550, t + 0.22, 0.2); tone(660, t + 0.44, 0.2); tone(880, t + 0.66, 0.3); }
    if (type === 'fall') { tone(880, t, 0.2); tone(660, t + 0.22, 0.2); tone(550, t + 0.44, 0.2); tone(440, t + 0.66, 0.3); }
    if (type === 'beep') { tone(1200, t, 0.1, 0.3, 'square'); tone(1200, t + 0.15, 0.1, 0.3, 'square'); }
    if (type === 'chime') { tone(523, t, 0.8, 0.3); tone(659, t + 0.1, 0.7, 0.25); tone(784, t + 0.2, 0.9, 0.3); tone(1047, t + 0.35, 1.0, 0.2); }
    if (type === 'pop') { tone(800, t, 0.05, 0.5, 'triangle'); tone(400, t + 0.05, 0.1, 0.3, 'triangle'); }
    if (type === 'alert') { tone(987, t, 0.15, 0.4, 'sawtooth'); tone(987, t + 0.2, 0.15, 0.4, 'sawtooth'); tone(1318, t + 0.4, 0.3, 0.4, 'sawtooth'); }
  } catch {}
};

const requestNotificationPermission = async () => {
  if ('Notification' in window && Notification.permission === 'default') {
    await Notification.requestPermission();
  }
};

const showBrowserNotification = (title, body) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, icon: '/favicon.ico' });
  }
};

export default function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedSound, setSelectedSound] = useState(() => localStorage.getItem(SOUND_KEY) || 'melody');
  const [notifPermission, setNotifPermission] = useState(() => 'Notification' in window ? Notification.permission : 'unsupported');
  const [muteUntil, setMuteUntil] = useState(() => {
    const v = localStorage.getItem(MUTE_UNTIL_KEY);
    return v ? Number(v) : null;
  });
  const ref = useRef(null);
  const muteUntilRef = useRef(muteUntil);
  const selectedSoundRef = useRef(selectedSound);
  const lastSoundAtRef = useRef(0);
  const lastRecordAtRef = useRef(0);
  const QUIET_PERIOD_MS = 120000; // 2 dakika boyunca yeni kayıt gelmediyse "sessiz dönem" — sonraki ilk kayıtta ses çalar
  const userRef = useRef(null);
  const [userLoaded, setUserLoaded] = useState(false);

  // Kullanıcıyı yükle (şube filtreleme için)
  useEffect(() => {
    base44.auth.me()
      .then(u => { userRef.current = u; })
      .catch(() => {})
      .finally(() => setUserLoaded(true));
  }, []);

  // Bu bildirim bu kullanıcıya gösterilmeli mi?
  const shouldNotify = (record) => {
    const u = userRef.current;
    if (!u) return false;
    if (u.role === 'admin') return true;
    const allowedIds = [u.branch_id, ...(u.extra_branch_ids || [])].filter(Boolean);
    const allowedNames = [u.branch_name, ...(u.extra_branch_names || [])].filter(Boolean);
    if (record.branch_id && allowedIds.includes(record.branch_id)) return true;
    if (record.branch_name && allowedNames.includes(record.branch_name)) return true;
    return false;
  };

  const isMuted = muteUntil && Date.now() < muteUntil;

  const handleMute12h = () => {
    const until = Date.now() + 12 * 60 * 60 * 1000;
    setMuteUntil(until);
    muteUntilRef.current = until;
    localStorage.setItem(MUTE_UNTIL_KEY, String(until));
  };

  const handleUnmute = () => {
    setMuteUntil(null);
    muteUntilRef.current = null;
    localStorage.removeItem(MUTE_UNTIL_KEY);
  };

  useEffect(() => {
    requestNotificationPermission().then(() => {
      if ('Notification' in window) setNotifPermission(Notification.permission);
    });
  }, []);

  // Diğer NotificationBell örneği (masüstü/mobil) ses ayarını değiştirirse senkronize et
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === SOUND_KEY) {
        const v = e.newValue || 'melody';
        setSelectedSound(v);
        selectedSoundRef.current = v;
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const handleSoundChange = (id) => {
    setSelectedSound(id);
    selectedSoundRef.current = id;
    localStorage.setItem(SOUND_KEY, id);
    if (id !== 'off') playSound(id);
  };

  // İlk kullanıcı etkileşiminde AudioContext'i hazırla (autoplay policy)
  useEffect(() => {
    const unlock = () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
      } catch {}
      document.removeEventListener('click', unlock);
      document.removeEventListener('touchstart', unlock);
    };
    document.addEventListener('click', unlock);
    document.addEventListener('touchstart', unlock);
    return () => {
      document.removeEventListener('click', unlock);
      document.removeEventListener('touchstart', unlock);
    };
  }, []);

  // Real-time subscription — kullanıcı yüklendikten sonra kurulur, ref'ler üzerinden güncel değerlere erişir
  useEffect(() => {
    if (!userLoaded) return;
    const unsubscribe = base44.entities.PolicyRecord.subscribe((event) => {
      if (event.type === 'create') {
        const record = event.data;
        if (!shouldNotify(record)) return;
        const notif = {
          id: event.id,
          title: 'Yeni Poliçe Yüklendi',
          description: `${record.branch_name || 'Bilinmeyen Şube'} · ${record.company_name || ''} · ${record.file_name || ''}`,
          time: new Date(),
          read: false,
        };
        setNotifications(prev => [notif, ...prev].slice(0, MAX_NOTIFICATIONS));
        setUnreadCount(c => c + 1);
        const currentlyMuted = muteUntilRef.current && Date.now() < muteUntilRef.current;
        const soundId = localStorage.getItem(SOUND_KEY) || selectedSoundRef.current;
        const now = Date.now();
        // Sadece uzun sessiz dönemden SONRA ilk kayıtta ses çal; arka arkaya gelen kayıtlarda çalma
        const wasQuiet = now - lastRecordAtRef.current > QUIET_PERIOD_MS;
        lastRecordAtRef.current = now;
        if (!currentlyMuted && wasQuiet && userRef.current?.role === 'admin' && soundId && soundId !== 'off') {
          lastSoundAtRef.current = now;
          playSound(soundId);
        }
        if (soundId !== 'off') {
          showBrowserNotification('Yeni Poliçe Yüklendi', `${record.branch_name || ''} · ${record.company_name || ''} · ${record.file_name || ''}`);
        }
      }
    });
    return unsubscribe;
  }, [userLoaded]);

  // Dışarı tıklayınca kapat
  useEffect(() => {
    const handleClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setShowSettings(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleOpen = () => {
    if (showSettings) { setShowSettings(false); return; }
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
    <div ref={ref} className="relative flex items-center gap-1">
      {/* Settings button */}
      <button
        onClick={() => { setShowSettings(s => !s); setOpen(false); }}
        className="flex items-center justify-center w-7 h-7 rounded-lg hover:bg-muted transition-colors"
        title="Ses ayarları"
      >
        <Settings className="w-3.5 h-3.5 text-muted-foreground" />
      </button>

      {/* Bell button */}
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

      {/* Settings panel */}
      {showSettings && (
        <div className="absolute right-0 top-11 w-64 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <span className="font-semibold text-sm">Bildirim Sesi</span>
            {isMuted ? (
              <button
                onClick={handleUnmute}
                className="flex items-center gap-1 text-xs text-red-600 font-medium hover:underline"
                title="Sesi aç"
              >
                <VolumeX className="w-3.5 h-3.5" />
                Susturuldu · Aç
              </button>
            ) : (
              <button
                onClick={handleMute12h}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                title="12 saat sessize al"
              >
                <VolumeX className="w-3.5 h-3.5" />
                12 saat sus
              </button>
            )}
          </div>
          {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
            <div className="px-4 py-2.5 bg-muted/40 border-b border-amber-100 flex items-center justify-between gap-2">
              <span className="text-xs text-amber-700">Tarayıcı bildirimleri kapalı</span>
              <button
                className="text-xs font-semibold text-amber-700 underline"
                onClick={async () => {
                  await requestNotificationPermission();
                  setNotifPermission(Notification.permission);
                }}
              >
                İzin Ver
              </button>
            </div>
          )}
          <div className="py-1 max-h-72 overflow-y-auto">
            {SOUND_OPTIONS.map(opt => (
              <div
                key={opt.id}
                className={`flex items-center justify-between px-4 py-2 cursor-pointer hover:bg-muted/50 transition-colors ${selectedSound === opt.id ? 'bg-primary/5' : ''}`}
                onClick={() => handleSoundChange(opt.id)}
              >
                <div className="flex items-center gap-2">
                  <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${selectedSound === opt.id ? 'border-primary' : 'border-muted-foreground/40'}`}>
                    {selectedSound === opt.id && <div className="w-1.5 h-1.5 rounded-full bg-primary" />}
                  </div>
                  <span className="text-sm">{opt.label}</span>
                </div>
                {opt.id !== 'off' && (
                  <button
                    onClick={(e) => { e.stopPropagation(); playSound(opt.id); }}
                    className="p-1 rounded hover:bg-muted transition-colors"
                    title="Önizle"
                  >
                    <Play className="w-3 h-3 text-muted-foreground" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Notifications panel */}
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