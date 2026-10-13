import React, { useState, useEffect } from 'react';
import html2canvas from 'html2canvas';
import { base44 } from '@/api/base44Client';
import { MessageSquarePlus, Camera, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import FeedbackDialog from './FeedbackDialog';

export default function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [capturing, setCapturing] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); }, []);

  const openPlain = () => { setMenuOpen(false); setOpen(true); };

  const openWithCapture = async () => {
    setMenuOpen(false);
    setCapturing(true);
    try {
      const canvas = await html2canvas(document.body, { useCORS: true, logging: false, scale: window.devicePixelRatio || 1 });
      await new Promise((resolve) => canvas.toBlob((blob) => { setCapturedBlob(blob); resolve(); }, 'image/png'));
      setOpen(true);
    } catch {
      toast.error('Ekran yakalanamadı, görseli elle ekleyebilirsiniz');
      setOpen(true);
    }
    setCapturing(false);
  };

  return (
    <>
      <div className="fixed top-2 right-14 md:right-32 md:top-3.5 z-40 flex flex-col items-end gap-2">
        <button
          onClick={() => setMenuOpen(o => !o)}
          title="Geri Bildirim Gönder"
          className="flex items-center justify-center gap-2 h-9 w-9 md:h-auto md:w-auto md:px-4 md:py-2.5 rounded-full bg-primary text-primary-foreground shadow-md md:shadow-lg hover:shadow-xl hover:scale-105 transition-all"
        >
          <MessageSquarePlus className="w-4 h-4 md:w-5 md:h-5" />
          <span className="hidden md:inline text-sm font-medium">Geri Bildirim</span>
        </button>
        {menuOpen && (
          <div className="flex flex-col gap-2 mt-2">
            <button
              onClick={openWithCapture}
              disabled={capturing}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-card text-foreground border border-border shadow-lg hover:bg-accent transition-all text-sm font-medium"
            >
              {capturing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              {capturing ? 'Yakalanıyor...' : 'Ekran görüntüsü al ve gönder'}
            </button>
            <button
              onClick={openPlain}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-card text-foreground border border-border shadow-lg hover:bg-accent transition-all text-sm font-medium"
            >
              <MessageSquarePlus className="w-4 h-4" />
              Sadece yaz
            </button>
          </div>
        )}
      </div>

      <FeedbackDialog
        open={open}
        onClose={() => setOpen(false)}
        user={user}
        capturedBlob={capturedBlob}
        onConsumeCapture={() => setCapturedBlob(null)}
      />
    </>
  );
}