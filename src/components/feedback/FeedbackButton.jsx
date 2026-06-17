import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { MessageSquarePlus } from 'lucide-react';
import FeedbackDialog from './FeedbackDialog';

export default function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); }, []);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Geri Bildirim Gönder"
        className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex items-center gap-2 px-4 py-3 rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl hover:scale-105 transition-all"
      >
        <MessageSquarePlus className="w-5 h-5" />
        <span className="hidden md:inline text-sm font-medium">Geri Bildirim</span>
      </button>
      <FeedbackDialog open={open} onClose={() => setOpen(false)} user={user} />
    </>
  );
}